"""The running editor keeps the lines another tool wrote into edits.json (story-pack apply / unpack).
Run: python -I -m unittest test_edits_sync   (from tools/story-editor)"""
import argparse
import json
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "story-pack"))
import story_editor as se  # noqa: E402
import story_text_fixes as sf  # noqa: E402


class EditsSync(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old_work = se.WORK
        se.WORK = self.tmp.name
        data = {"texts": {"a.k1": ["Hello"], "a.k2": ["Farewell"], "a.k3": ["Yes"]}, "phoneTexts": {}}
        self.store = se.Store(data)
        self.path = os.path.join(self.tmp.name, "edits.json")

    def tearDown(self):
        se.WORK = self.old_work
        self.tmp.cleanup()

    def edits(self):
        with open(self.path, encoding="utf-8") as f:
            return json.load(f)["edits"]

    def test_save_keeps_lines_written_by_apply(self):
        self.store.save("a.k1", "Hi")
        fixes = os.path.join(self.tmp.name, "fixes.json")
        cache = os.path.join(self.tmp.name, "cache.json")
        with open(fixes, "w", encoding="utf-8") as f:
            json.dump({"version": 1, "items": {"a.k2": {"was": "Farewell", "text": "Goodbye"}}}, f)
        with open(cache, "w", encoding="utf-8") as f:
            json.dump({"texts": {"a.k2": ["Farewell"]}}, f)
        sf.cmd_apply(argparse.Namespace(fixes=fixes, cache=cache, out=self.path))   # while the editor runs
        self.store.save("a.k3", "Yes!")
        e = self.edits()
        self.assertEqual({k: v["text"] for k, v in e.items()}, {"a.k1": "Hi", "a.k2": "Goodbye", "a.k3": "Yes!"})
        self.assertEqual(self.store.info("a.k2")["text"], "Goodbye")

    def test_revert_keeps_lines_written_by_another_tool(self):
        self.store.save("a.k1", "Hi")
        e = self.edits()
        e["a.k2"] = {"text": "Bye", "updated": "x"}
        with open(self.path, "w", encoding="utf-8") as f:
            json.dump({"note": "n", "edits": e}, f)
        self.store.revert("a.k1")
        self.assertEqual(self.edits(), {"a.k2": {"text": "Bye", "updated": "x"}})


if __name__ == "__main__":
    unittest.main()
