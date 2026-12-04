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
        self.saved = (se.GCG1_DIR, dict(se.CFG))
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
        se.gcg1_mark("text", stamp)
        self.assertTrue(se.gcg1_steps()[0][0][1])
        os.utime(self.apk, (1, 1))                           # another APK file: the text is old
        self.assertFalse(se.gcg1_steps()[0][0][1])


if __name__ == "__main__":
    unittest.main()
