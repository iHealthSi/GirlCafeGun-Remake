"""Tests of translation_pack.py on made-up lines (no game files needed).

Run: python -I tools/gcg1/test_translation_pack.py
"""
import json
import os
import re
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import translation_pack as tp  # noqa: E402

HAN = re.compile("[㐀-䶿一-鿿]")


class Pack(unittest.TestCase):
    def test_hash_stable_and_salted(self):
        self.assertEqual(tp.line_hash("你好"), tp.line_hash("你好"))
        self.assertEqual(len(tp.line_hash("你好")), tp.HASH_LEN)
        self.assertNotEqual(tp.line_hash("你好"), tp.line_hash("你好 "))
        self.assertEqual(tp.line_hash("é"), tp.line_hash("é"))        # NFC

    def test_left_out(self):
        items, n = tp.make_pack({"甲乙": "A", "丙丁": "", "戊己": "still 中文", "庚辛": "Official"}, official={"庚辛": "O"})
        self.assertEqual(items, {tp.line_hash("甲乙"): "A"})
        self.assertEqual(n, {"empty": 1, "chinese": 1, "official": 1})

    def test_file_has_no_chinese(self):
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, "p.json")
            items, _ = tp.make_pack({"第一句话": "Line one", "第二句": "Line two"})
            tp.write_pack(f, items)
            raw = open(f, encoding="utf-8").read()
            self.assertFalse(HAN.search(raw))
            self.assertEqual(tp.read_pack(f), items)
            self.assertEqual(raw.count("\n"), 4)                    # header, two lines, closing

    def test_other_salt_refused(self):
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, "p.json")
            json.dump({"version": 1, "salt": "other", "hashLen": tp.HASH_LEN, "items": {}}, open(f, "w"))
            with self.assertRaises(SystemExit):
                tp.read_pack(f)


class Unpack(unittest.TestCase):
    def test_own_lines_win(self):
        pack, _ = tp.make_pack({"甲": "pack A", "乙": "pack B"})
        items, n = tp.unpack(pack, {"甲", "乙", "丙"}, old={"甲": "mine"})
        self.assertEqual(items, {"甲": "mine", "乙": "pack B"})
        self.assertEqual(n, {"lines": 3, "pack": 1, "kept": 1, "missing": 1})

    def test_empty_own_line_filled(self):
        pack, _ = tp.make_pack({"甲": "pack A"})
        items, n = tp.unpack(pack, {"甲"}, old={"甲": ""})
        self.assertEqual(items, {"甲": "pack A"})

    def test_source_lines(self):
        text = {"units": {"a": {"zh": "你好"}, "b": {"zh": "OK"}, "c": {"zh": ""}, "d": {"zh": "你好"}}}
        self.assertEqual(tp.source_lines(text), {"你好"})

    def test_round_trip_files(self):
        with tempfile.TemporaryDirectory() as d:
            j = lambda n: os.path.join(d, n)
            json.dump({"items": {"你好": "Hello", "再见": "Bye"}}, open(j("tr.json"), "w", encoding="utf-8"), ensure_ascii=False)
            json.dump({"units": {"x": {"zh": "你好"}, "y": {"zh": "谢谢"}}}, open(j("text.json"), "w", encoding="utf-8"),
                      ensure_ascii=False)
            ns = lambda **k: type("A", (), k)
            tp.cmd_pack(ns(translation=j("tr.json"), official=j("none.json"), pack=j("pack.json")))
            tp.cmd_unpack(ns(pack=j("pack.json"), text=j("text.json"), out=j("out.json")))
            out = json.load(open(j("out.json"), encoding="utf-8"))
            self.assertEqual(out["items"], {"你好": "Hello"})
            self.assertEqual(out["models"], {"pack": "pack.json"})


if __name__ == "__main__":
    unittest.main()
