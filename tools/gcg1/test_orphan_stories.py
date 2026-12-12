"""Tests of Extract.orphan_stories: dialogue lines that no talk script plays become story scenes.

Run: python -I tools/gcg1/test_orphan_stories.py
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gcg1  # noqa: E402


def table(ex, rows):
    """rows: (line, index or None, Chinese) of language/talk.txt, as lang_table makes its units."""
    rel = "language/talk.txt"
    for li, index, zh in rows:
        key = "gcg1.talk.%s" % (index or "L%d" % li)
        ex.unit(key, zh, "lang", rel, [rel, li, 1])


class OrphanStories(unittest.TestCase):
    def setUp(self):
        gcg1.log = lambda *a: None
        self.ex = gcg1.Extract("none.apk")

    def test_runs_become_scenes_with_title_parts(self):
        rows = [(10, None, "调查邀请")] + [(11 + i, "Msg.10%02d" % (i + 1), "第%d句" % i) for i in range(6)]
        rows += [(18, None, "冰之舞")] + [(19 + i, "Msg.11%02d" % i, "第二%d句" % i) for i in range(4)]
        rows += [(30, "Msg.2001", "别的")]                                 # after a gap: its own run, too short
        table(self.ex, rows)
        self.ex.used.add("gcg1.talk.Msg.1003")                              # a talk script plays this one
        out = self.ex.orphan_stories()
        self.assertEqual(out, [("gcg1/orphan/talk/Msg.1001", "gcg1.talk.L10", "Msg.1001")])
        sc = self.ex.scenes["gcg1/orphan/talk/Msg.1001"]
        self.assertEqual([s["steps"][0] for s in sc["sections"]],
                         [{"t": "title", "k": "gcg1.talk.L10"}, {"t": "title", "k": "gcg1.talk.L18"}])
        self.assertEqual(len(sc["sections"][0]["steps"]), 1 + 5)
        self.assertNotIn("gcg1.talk.Msg.1003", sc["keys"])
        self.assertNotIn("gcg1.talk.Msg.2001", self.ex.used)
        self.assertIn("gcg1.talk.Msg.1100", self.ex.used)

    def test_short_run_stays_in_lists(self):
        table(self.ex, [(5, "Msg.2004", "我买给你吧！"), (6, "Msg.2005", "我买给你吧。")])
        self.assertEqual(self.ex.orphan_stories(), [])
        self.assertFalse(self.ex.used)


if __name__ == "__main__":
    unittest.main()
