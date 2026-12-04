"""Self-test of story_translation_pack.py with invented lines (no game text). Run: python -I tools/story-pack/test_story_translation_pack.py"""
import argparse
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import story_translation_pack as sp  # noqa: E402


def main():
    with tempfile.TemporaryDirectory() as d:
        mine = {"texts": {"a.k1": ["Hello", "你好", "你好"], "a.k2": ["Bye", "再见"], "a.k3": ["Official", "无", "Official"],
                          "a.k4": ["left 漏", "漏", "漏"]},
                "source": {"a.k1": "你好", "a.k2": "再见", "a.k3": "无", "a.k4": "漏"}}
        cache, pack, out = (os.path.join(d, n) for n in ("cache.json", "pack.json", "edits.json"))
        json.dump(mine, open(cache, "w", encoding="utf-8"), ensure_ascii=False)
        sp.cmd_pack(argparse.Namespace(cache=cache, pack=pack))
        raw = open(pack, encoding="utf-8").read()
        assert not sp.HAN.search(raw), "pack holds Chinese"
        assert "Hello" in raw and "Official" not in raw and "left" not in raw
        # a user with the same Chinese lines and an edit of her own on a.k2
        yours = {"texts": {"a.k1": ["你好"], "a.k2": ["再见"], "a.k3": ["无"]}, "source": mine["source"]}
        json.dump(yours, open(cache, "w", encoding="utf-8"), ensure_ascii=False)
        json.dump({"note": "n", "edits": {"a.k2": {"text": "See you", "updated": "x"}}}, open(out, "w", encoding="utf-8"))
        sp.cmd_unpack(argparse.Namespace(cache=cache, pack=pack, out=out, include_official=False))
        e = json.load(open(out, encoding="utf-8"))["edits"]
        assert e["a.k1"]["text"] == "Hello", e
        assert e["a.k2"]["text"] == "See you", "own edit must win"
        assert "a.k3" not in e and "a.k4" not in e
    print("ok")


if __name__ == "__main__":
    main()
