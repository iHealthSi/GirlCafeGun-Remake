"""Self-test of story_text_fixes.py with invented lines, and a check of the shipped fixes file.
Run: python -I tools/story-pack/test_story_text_fixes.py"""
import argparse
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import story_text_fixes as sf  # noqa: E402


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
        json.dump({"version": 1, "items": items}, open(fixes, "w", encoding="utf-8"))
        json.dump({"texts": {"a.k1": ["playname: Hi"], "a.k2": ["Farewell"], "a.k4": ["So ,"]}}, open(cache, "w", encoding="utf-8"))
        json.dump({"note": "n", "edits": {"a.k4": {"text": "So then,", "updated": "x"}}}, open(out, "w", encoding="utf-8"))
        sf.cmd_apply(argparse.Namespace(fixes=fixes, cache=cache, out=out))
        e = json.load(open(out, encoding="utf-8"))["edits"]
        assert e["a.k1"]["text"] == "playername: Hi", e
        assert "a.k2" not in e
        assert e["a.k3"]["text"] == "Go."
        assert e["a.k4"]["text"] == "So then,", "own edit must win"
    print("ok")


if __name__ == "__main__":
    main()
