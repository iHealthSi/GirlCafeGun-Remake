"""GCG-1 machine translation pack: our English lines of the 2017 client, without its Chinese text.

The same idea as tools/story-pack (the Railgun collab lines): the Chinese line is game text and stays out of git, so
the pack keeps only our English line, keyed by a salted hash of the Chinese line. The translation file of
`gcg1.py translate` maps a Chinese line to its English line (every unit with that line gets it), so the hash is of
the line alone, not of a text key.

  pack    translation-en.json -> tools/gcg1/translations/gcg1-en.pack.json   (maintainer; hash -> English, no Chinese)
  unpack  pack + gcg1-text.json (gcg1.py extract of YOUR copy of the APK) -> translation-en.json
          Every Chinese line of your APK is hashed; a hash the pack knows gives the English line. Lines already in
          translation-en.json (your own translate run) stay as they are.
  verify  how many Chinese lines of your APK the pack covers (writes nothing)

After unpack, the story editor (--gcg1-en) and `gcg1.py patch` read translation-en.json as before. The pack never
holds a Chinese character (lines whose English still holds Chinese are left out) nor an official English line (the
lines of official-en.json are left out). A hash does not give the Chinese line back.
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from gcg1 import default_dir  # noqa: E402

PACK_VERSION = 1
SALT = "gcg1-en-pack-v1\n"
HASH_LEN = 16  # hex chars = 64 bits; pack refuses a collision
HAN = re.compile("[㐀-䶿一-鿿]")
DEFAULT_PACK = os.path.join(HERE, "translations", "gcg1-en.pack.json")


def line_hash(zh):
    return hashlib.sha256((SALT + unicodedata.normalize("NFC", zh)).encode("utf-8")).hexdigest()[:HASH_LEN]


def load_json(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def save_json(p, data):
    os.makedirs(os.path.dirname(os.path.abspath(p)), exist_ok=True)
    with open(p + ".tmp", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(p + ".tmp", p)


def write_pack(path, items):
    """One entry per line, sorted by hash: small diffs, stable bytes."""
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path + ".tmp", "w", encoding="utf-8", newline="\n") as f:
        f.write('{"version": %d, "salt": %s, "hashLen": %d, "items": {\n'
                % (PACK_VERSION, json.dumps(SALT.strip()), HASH_LEN))
        f.write(",\n".join("%s: %s" % (json.dumps(k), json.dumps(items[k], ensure_ascii=False)) for k in sorted(items)))
        f.write("\n}}\n")
    os.replace(path + ".tmp", path)


def read_pack(path):
    d = load_json(path)
    if d.get("version") != PACK_VERSION or d.get("hashLen") != HASH_LEN or d.get("salt") != SALT.strip():
        raise SystemExit("pack %s: version, salt or hash length differs from this tool" % path)
    return d["items"]


def make_pack(translation, official=()):
    """{Chinese: English} -> ({hash: English}, counts). Leaves out empty lines, English that still holds Chinese and
    lines with an official English line."""
    items, n = {}, {"empty": 0, "chinese": 0, "official": 0}
    official = set(official)
    for zh, en in translation.items():
        if zh in official:
            n["official"] += 1
        elif not en or not en.strip():
            n["empty"] += 1
        elif HAN.search(en):
            n["chinese"] += 1
        else:
            h = line_hash(zh)
            if h in items and items[h] != en:
                raise SystemExit("hash collision on %s: raise HASH_LEN" % h)
            items[h] = en
    return items, n


def source_lines(text):
    """Every Chinese line of an extracted text file (gcg1.py extract: units[*].zh)."""
    return {u["zh"] for u in text["units"].values() if u.get("zh") and HAN.search(u["zh"])}


def unpack(pack, lines, old=None):
    """-> (items for translation-en.json, counts). A line in old (your own translation) stays as it is."""
    items = dict(old or {})
    n = {"lines": len(lines), "pack": 0, "kept": 0}
    for zh in sorted(lines):
        en = pack.get(line_hash(zh))
        if not en:
            continue
        if items.get(zh):
            n["kept"] += 1
        else:
            items[zh] = en
            n["pack"] += 1
    n["missing"] = sum(1 for zh in lines if not items.get(zh))
    return items, n


def cmd_pack(a):
    official = load_json(a.official).get("items", {}) if a.official and os.path.exists(a.official) else {}
    items, n = make_pack(load_json(a.translation)["items"], official)
    write_pack(a.pack, items)
    print("packed %d lines (left out: %d empty, %d English that still holds Chinese, %d with official English) -> %s"
          % (len(items), n["empty"], n["chinese"], n["official"], a.pack))


def cmd_unpack(a):
    pack = read_pack(a.pack)
    lines = source_lines(load_json(a.text))
    old = load_json(a.out) if os.path.exists(a.out) else {}
    items, n = unpack(pack, lines, old.get("items", {}))
    models = dict(old.get("models", {}), pack=os.path.basename(a.pack))
    save_json(a.out, {"version": 1, "items": items, "failed": old.get("failed", {}), "models": models,
                      "unpacked": datetime.datetime.now().isoformat(timespec="seconds")})
    print("your APK: %d Chinese lines; from the pack %d, your own kept %d; still Chinese %d -> %s"
          % (n["lines"], n["pack"], n["kept"], n["missing"], a.out))


def cmd_verify(a):
    pack = read_pack(a.pack)
    lines = source_lines(load_json(a.text))
    hit = sum(1 for zh in lines if line_hash(zh) in pack)
    print("your APK: %d Chinese lines; the pack covers %d (%.1f%%); pack size %d"
          % (len(lines), hit, 100.0 * hit / max(1, len(lines)), len(pack)))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    d = default_dir()
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    pk = sub.add_parser("pack", help="translation file -> hash-keyed pack (no Chinese)")
    pk.add_argument("--translation", default=os.path.join(d, "translation-en.json"))
    pk.add_argument("--official", default=os.path.join(d, "official-en.json"),
                    help="official-en.json of gcg1.py match: its lines stay out of the pack")
    pk.add_argument("--pack", default=DEFAULT_PACK)
    pk.set_defaults(fn=cmd_pack)
    up = sub.add_parser("unpack", help="pack + text file of your APK -> translation file (your own lines stay)")
    up.add_argument("--pack", default=DEFAULT_PACK)
    up.add_argument("--text", default=os.path.join(d, "gcg1-text.json"), help="output of `gcg1.py extract`")
    up.add_argument("--out", default=os.path.join(d, "translation-en.json"))
    up.set_defaults(fn=cmd_unpack)
    vf = sub.add_parser("verify", help="how many lines of your APK the pack covers")
    vf.add_argument("--pack", default=DEFAULT_PACK)
    vf.add_argument("--text", default=os.path.join(d, "gcg1-text.json"))
    vf.set_defaults(fn=cmd_verify)
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
