"""Tests of the GCG-1 options of the story editor: shown only with the user's APK or its unpacked files.

Run: python -I tools/story-editor/test_gcg1_options.py
"""
import argparse
import json
import os
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import story_editor as se  # noqa: E402


def args(**kw):
    a = dict(gcg1_apk=None, gcg1_tools=None, gcg1=None, gcg1_en=None, gcg1_official=None, gcg1_art=None)
    a.update(kw)
    return argparse.Namespace(**a)


def empty_data():
    return {"scenes": {"m/1": {}}, "texts": {"k": ["x"]}, "source": {}, "nav": {"main": []}}


class Options(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = self.tmp.name
        self.saved = (se.GCG1_DIR, dict(se.CFG), dict(se.DOTNET), dict(se.AUDIO.bad))
        se.DOTNET["ok"] = False
        se.GCG1_DIR = os.path.join(d, "work", "gcg1")
        self.tools = os.path.join(d, "gcg1")
        os.makedirs(self.tools)
        open(os.path.join(self.tools, "gcg1.py"), "w").close()
        self.apk = os.path.join(d, "game.apk")
        with zipfile.ZipFile(self.apk, "w") as z:
            z.writestr("AndroidManifest.xml", b"")

    def tearDown(self):
        se.GCG1_DIR = self.saved[0]
        se.CFG.clear()
        se.CFG.update(self.saved[1])
        se.DOTNET.clear()
        se.DOTNET.update(self.saved[2])
        se.AUDIO.bad.clear()
        se.AUDIO.bad.update(self.saved[3])
        self.tmp.cleanup()

    def test_nothing_hides_gcg1(self):
        se.configure_gcg1(args(gcg1_tools=self.tools))
        self.assertIsNone(se.CFG["gcg1"])
        self.assertIsNone(se.CFG["gcg1_art"])
        self.assertNotIn("gcg1", se.unpack_kinds())
        self.assertEqual(se.attach_gcg1(empty_data())["nav"]["gcg1"], [])

    def test_apk_offers_unpack_and_is_remembered(self):
        se.configure_gcg1(args(gcg1_apk=self.apk, gcg1_tools=self.tools))
        self.assertIn("gcg1", se.unpack_kinds())
        self.assertEqual(se.CFG["gcg1"], os.path.join(se.GCG1_DIR, "gcg1-text.json"))
        self.assertEqual(se.attach_gcg1(empty_data())["nav"]["gcg1"], [])       # not unpacked yet: no tab
        se.configure_gcg1(args(gcg1_tools=self.tools))                          # the next start, no flag
        self.assertEqual(se.CFG["gcg1_apk"], os.path.abspath(self.apk))
        self.assertIn("gcg1", se.unpack_kinds())

    def test_no_tools_no_unpack(self):
        se.configure_gcg1(args(gcg1_apk=self.apk, gcg1_tools=os.path.join(self.tmp.name, "nope")))
        self.assertNotIn("gcg1", se.unpack_kinds())

    def test_apk_gone_unpack_still_shown(self):
        se.configure_gcg1(args(gcg1_apk=self.apk, gcg1_tools=self.tools))
        text = {"units": {"gcg1.a": {"zh": "你好", "file": "f"}}, "scenes": {}, "nav": [{"part": "p", "title": "t",
                                                                                     "scenes": []}]}
        with open(se.gcg1_paths()["text"], "w", encoding="utf-8") as f:
            json.dump(text, f, ensure_ascii=False)
        os.remove(self.apk)
        se.configure_gcg1(args(gcg1_tools=self.tools))
        self.assertIsNone(se.CFG["gcg1_apk"])
        self.assertNotIn("gcg1", se.unpack_kinds())
        data = se.attach_gcg1(empty_data())
        self.assertEqual(len(data["nav"]["gcg1"]), 1)
        self.assertEqual(data["texts"]["gcg1.a"], ["你好"])

    def test_text_flag_wins(self):
        mine = os.path.join(self.tmp.name, "mine.json")
        se.configure_gcg1(args(gcg1_apk=self.apk, gcg1_tools=self.tools, gcg1=mine))
        self.assertEqual(se.CFG["gcg1"], os.path.abspath(mine))
        self.assertNotIn("gcg1", se.unpack_kinds())

    def test_steps_and_marks(self):
        se.configure_gcg1(args(gcg1_apk=self.apk, gcg1_tools=self.tools))
        se.CFG.update(lang=None, data=None, official=[], source=None)
        steps, stamp = se.gcg1_steps()
        self.assertEqual([s[0] for s in steps][:3], ["text", "official English", "our English"])
        self.assertTrue(steps[3][0].startswith("pictures, music"))
        self.assertFalse(any(s[1] for s in steps))
        self.assertIsNone(steps[1][2])                       # no Chinese table: the match cannot run
        self.assertIn("--source", steps[1][3])
        open(se.gcg1_paths()["text"], "w").close()
        se.gcg1_mark("text", stamp)                          # a text of version 1 (no stories with no script)
        self.assertFalse(se.gcg1_steps()[0][0][1])
        se.gcg1_mark(*se.gcg1_step_mark("text", steps[0][2], stamp))
        self.assertTrue(se.gcg1_steps()[0][0][1])
        os.utime(self.apk, (1, 1))                           # another APK file: the text is old
        self.assertFalse(se.gcg1_steps()[0][0][1])

    def test_characters_need_dotnet_sdk_10(self):
        se.configure_gcg1(args(gcg1_apk=self.apk, gcg1_tools=self.tools))
        se.CFG.update(lang=None, data=None, official=[], source=None)
        art = se.gcg1_steps()[0][3]
        self.assertEqual((art[0], art[2][-1]), ("pictures, music", "bg,audio"))
        self.assertIn(".NET SDK 10", art[3])
        se.DOTNET["ok"] = True
        art = se.gcg1_steps()[0][3]
        self.assertEqual((art[0], art[2][-1], art[3]), ("pictures, music, characters", "bg,audio,l2d", ""))

    def test_failed_step_not_rerun_at_start(self):
        """A step that failed for this APK (e.g. no .NET SDK) must not restart the unpack at every server start."""
        se.configure_gcg1(args(gcg1_apk=self.apk, gcg1_tools=self.tools))
        se.CFG.update(lang=None, data=None, official=[], source=None)
        steps, stamp = se.gcg1_steps()
        self.assertTrue(se.gcg1_pending())
        for name, step in (("text", "text"), ("en", "our English")):
            open(se.gcg1_paths()[name], "w").close()
            se.gcg1_mark(*se.gcg1_step_mark(step, None, stamp))
        self.assertTrue(se.gcg1_pending())                   # the art step is still to do
        art = steps[3]
        key, value = se.gcg1_step_mark(art[0], art[2], stamp)
        self.assertEqual((key, value), ("art", stamp + "|bg,audio"))
        se.gcg1_mark("failed-art", value)
        self.assertFalse(se.gcg1_pending())                  # it failed for this APK: the start does not run it
        se.DOTNET["ok"] = True                               # the SDK is there now: another art step
        self.assertTrue(se.gcg1_pending())
        os.makedirs(se.gcg1_paths()["art"])
        se.gcg1_mark("art", se.gcg1_step_mark(art[0], se.gcg1_steps()[0][3][2], stamp)[1])
        self.assertNotIn("failed-art", se.gcg1_state())      # done: the failure mark goes
        self.assertFalse(se.gcg1_pending())

    def test_failed_text_stops_everything(self):
        se.configure_gcg1(args(gcg1_apk=self.apk, gcg1_tools=self.tools))
        se.CFG.update(lang=None, data=None, official=[], source=None)
        se.gcg1_mark("failed-text", se.gcg1_step_mark("text", None, se.gcg1_steps()[1])[1])
        self.assertFalse(se.gcg1_pending())
        os.utime(self.apk, (1, 1))                           # another APK: try again
        self.assertTrue(se.gcg1_pending())

    def run_text_step(self, code):
        with open(os.path.join(self.tools, "gcg1.py"), "w") as f:
            f.write("import sys\nsys.exit(%d)\n" % code)
        se.configure_gcg1(args(gcg1_apk=self.apk, gcg1_tools=self.tools))
        se.CFG.update(lang=None, data=None, official=[], source=None)
        st = {"state": "running", "done": 0, "total": 0, "current": "", "errors": [], "seconds": 0}
        se.Unpack.run_gcg1(st, None)
        return st

    def test_stopped_tool_is_no_failure(self):
        """Ctrl+C or a closed console window ends the tool too: the next start runs the step again."""
        st = self.run_text_step(0xC000013A if os.name == "nt" else 130)
        self.assertEqual(st["state"], "stopped")
        self.assertNotIn("failed-text", se.gcg1_state())
        self.assertTrue(se.gcg1_pending())

    def test_failing_tool_is_marked(self):
        st = self.run_text_step(3)
        self.assertEqual(len(st["errors"]), 1)
        self.assertIn("failed-text", se.gcg1_state())
        self.assertFalse(se.gcg1_pending())

    def test_gcg1_sound_not_unpacked_yet_is_no_failure(self):
        """A GCG-1 sound asked for before the art step: no lasting failure, it plays once the step is done."""
        se.CFG.update(gcg1_art=None, vgmstream=os.path.join(self.tmp.name, "vgmstream-cli"))
        key = "g1:prefab/music/not_unpacked_test"
        with self.assertRaises(LookupError):
            se.AUDIO.file(key, True)
        self.assertNotIn((key, True), se.AUDIO.bad)
        se.AUDIO.bad[(key, True)] = "old failure"
        se.AUDIO.bad[("5013", True)] = "remake failure"
        se.AUDIO.forget_gcg1()
        self.assertEqual(list(se.AUDIO.bad), [("5013", True)])


if __name__ == "__main__":
    unittest.main()
