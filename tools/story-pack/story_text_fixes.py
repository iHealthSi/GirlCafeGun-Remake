"""Typo fixes of the official English story lines, put into the story editor's edits file.

translations/story-fixes.json holds, per text key, the official English line as the game ships it ("was") and the
fixed line ("text"). Examples: "playname:" where the game replaces only the exact word "playername" with the player's
name, "desktop ?", "called<color=...>", "it;s", "you are are serious".

  apply   story-fixes.json -> tools/story-editor/work/edits.json (the editor's own edits file)
          A line you edited yourself stays as it is. A line whose text in your files is not "was" is skipped.
          Then use "Export lang.u" in the editor.
  check   the fixes file itself: every "text" differs from its "was", no Chinese, no leftover typo patterns.

The story editor cache (tools/story-editor/work/cache/story-<id>.json, newest unless --cache) gives the text of your
files for the lines it shows. Lines the editor does not show (cafe event scenes, for one) are not in the cache: their
fix is written without that comparison, and Export sets only that key.
"""
import argparse
import datetime
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_FIXES = os.path.join(HERE, "translations", "story-fixes.json")
EDITOR_WORK = os.path.join(os.path.dirname(HERE), "story-editor", "work")
HAN = re.compile("[㐀-䶿一-鿿]")
# what the fixes remove; a fixed line must not hold one of these
LEFTOVER = [
    re.compile(r"\b[Pp]layname\b|\bPlayername\b|\bplayer name\b"),  # the client replaces only "playername"
    re.compile(r"\w [?!,]|\w \.(?!\.)"),                              # a space before punctuation
    re.compile(r"[A-Za-z]<color"),                                      # a word glued to a colour tag
    re.compile(r"[a-z];[a-z]"),                                         # ";" for an apostrophe
]


def load_json(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def read_fixes(path):
    d = load_json(path)
    if d.get("version") != 1:
        sys.exit("fixes %s: unknown version" % path)
    return d["items"]


def newest_cache():
    d = os.path.join(EDITOR_WORK, "cache")
    c = [os.path.join(d, f) for f in os.listdir(d) if f.startswith("story-") and f.endswith(".json")] if os.path.isdir(d) else []
    return max(c, key=os.path.getmtime) if c else None


def problems(items):
    out = []
    for k, e in sorted(items.items()):
        was, text = e.get("was"), e.get("text")
        if not isinstance(was, str) or not isinstance(text, str) or not text.strip():
            out.append("%s: needs a was and a text" % k)
        elif was == text:
            out.append("%s: text equals was" % k)
        elif HAN.search(text) or HAN.search(was):
            out.append("%s: holds Chinese" % k)
        else:
            out += ["%s: still matches %s" % (k, p.pattern) for p in LEFTOVER if p.search(text)]
    return out


def plan(items, cache):
    """-> ({key: text} to write, [keys whose text in your files is not "was"])."""
    texts = cache["texts"] if cache else {}
    write, differ = {}, []
    for k, e in sorted(items.items()):
        cur = texts.get(k, [None])[0] if k in texts else None
        if k in texts and cur != e["was"]:
            if cur != e["text"]:
                differ.append(k)
            continue
        write[k] = e["text"]
    return write, differ


def cmd_apply(a):
    items = read_fixes(a.fixes)
    bad = problems(items)
    if bad:
        sys.exit("fixes file: " + "; ".join(bad))
    cache = load_json(a.cache) if a.cache else None
    write, differ = plan(items, cache)
    old = load_json(a.out) if os.path.exists(a.out) else {}
    edits = dict(old.get("edits", {}))
    kept = sorted(k for k in write if "text" in edits.get(k, {}) and edits[k]["text"] != write[k])
    now = datetime.datetime.now().isoformat(timespec="seconds")
    for k, text in write.items():
        if "text" not in edits.get(k, {}):                    # your own edit wins; a tag-only entry gets the text
            edits[k] = dict(edits.get(k, {}), text=text, updated=now)
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    with open(a.out + ".tmp", "w", encoding="utf-8") as f:
        json.dump({"note": old.get("note", "story editor edits: key -> text / tag"), "edits": edits}, f, ensure_ascii=False, indent=1)
    os.replace(a.out + ".tmp", a.out)
    print("fixes %d; written %d; kept your own edit on %d; your text differs, skipped %d -> %s"
          % (len(items), len(write) - len(kept), len(kept), len(differ), a.out))
    for k in differ:
        print("  skipped (your text is not the known one):", k)


def cmd_check(a):
    items = read_fixes(a.fixes)
    bad = problems(items)
    for b in bad:
        print(b)
    print("fixes %d, problems %d" % (len(items), len(bad)))
    return 1 if bad else 0


def main(argv=None):
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("apply", help="fixes -> edits file")
    s.add_argument("--cache", default=None, help="story editor cache (default: the newest in tools/story-editor/work/cache)")
    s.add_argument("--out", default=os.path.join(EDITOR_WORK, "edits.json"), help="edits file; lines already in it are kept")
    s.add_argument("--fixes", default=DEFAULT_FIXES)
    s.set_defaults(fn=cmd_apply)
    s = sub.add_parser("check", help="check the fixes file")
    s.add_argument("--fixes", default=DEFAULT_FIXES)
    s.set_defaults(fn=cmd_check)
    a = p.parse_args(argv)
    if a.cmd == "apply" and a.cache is None:
        a.cache = newest_cache()
    return a.fn(a) or 0


if __name__ == "__main__":
    sys.exit(main())
