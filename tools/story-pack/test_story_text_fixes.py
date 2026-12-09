"""Self-test of story_text_fixes.py with invented lines, and a check of the shipped fixes file.
Run: python -I tools/story-pack/test_story_text_fixes.py"""
import argparse
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import unittest  # noqa: E402

import story_text_fixes as sf  # noqa: E402


def _write_json(path, obj, **kw):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, **kw)


def _read_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _read_text(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def main():
    # the shipped file is clean
    assert sf.problems(sf.read_fixes(sf.DEFAULT_FIXES)) == []
    # a fix that leaves a typo pattern, or changes nothing, is refused
    assert sf.problems({"k": {"was": "playname: Hi", "text": "Playername: Hi"}})
    assert sf.problems({"k": {"was": "Hi .", "text": "Hi ."}})
    assert sf.problems({"k": {"was": "Hi .", "text": "Hi."}}) == []
    with tempfile.TemporaryDirectory() as d:
        fixes, cache, out = (os.path.join(d, n) for n in ("fixes.json", "cache.json", "edits.json"))
        items = {"a.k1": {"was": "playname: Hi", "text": "playername: Hi"},   # in the cache, known text
                 "a.k2": {"was": "Bye ?", "text": "Bye?"},                    # in the cache, other text
                 "a.k3": {"was": "Go .", "text": "Go."},                      # not in the cache
                 "a.k4": {"was": "So ,", "text": "So,"}}                      # your own edit
        _write_json(fixes, {"version": 1, "items": items})
        _write_json(cache, {"texts": {"a.k1": ["playname: Hi"], "a.k2": ["Farewell"], "a.k4": ["So ,"]}})
        _write_json(out, {"note": "n", "edits": {"a.k4": {"text": "So then,", "updated": "x"}}})
        sf.cmd_apply(argparse.Namespace(fixes=fixes, cache=cache, out=out))
        e = _read_json(out)["edits"]
        assert e["a.k1"]["text"] == "playername: Hi", e
        assert "a.k2" not in e
        assert e["a.k3"]["text"] == "Go."
        assert e["a.k4"]["text"] == "So then,", "own edit must win"
    print("ok")


class SelfTest(unittest.TestCase):
    """The same checks under python -m unittest discover."""
    def test_main(self):
        main()


if __name__ == "__main__":
    main()
