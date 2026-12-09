"""Game tables for the catalog, read from the player's own game data.

The game data folder is the app's files/ folder or the place where the data packs were unpacked: it holds
setting.u, lang.u and l2d/girlNN/*.u (the same folder the story editor reads). materialize() writes the few tables
the viewer needs into a cache folder, as plain text, once for each version of the input files:

    girl/girlinfo.txt, girl/spinesuit.txt, girl/suit.txt          text tables of setting.u (names, dress-up skins)
    live2d/action.txt, sequence.txt, motions.txt, look_at.txt     text tables of setting.u (idle, touch, look-at)
    item/charactercard.txt                                         the card table (card and outfit names)
    lang.json                                                      lang.u: text key -> text

The card table is a ScriptableObject, not a text table. Its field layout is in the IL2CPP metadata of the APK, so
release/client/asset_tools.py (typed_tables) needs the release APK to read it (--apk). Without the APK the card
names are missing and card models are listed by outfit and id.
"""
import glob
import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))


def client_dir():
    """The release/client folder of the Remake repository (it holds asset_tools.py, the card table reader), or None.
    $GCG_CLIENT_DIR, then release/client of the repository this tool sits in, then (a copy of the tool inside the
    Offline repository) repos/GirlCafeGun-Remake*/release/client, the main clone first."""
    found = [os.environ.get("GCG_CLIENT_DIR"), os.path.join(REPO, "release", "client")]
    # sorted by repository folder name (a path sort puts "GirlCafeGun-Remake-wt-x\" before "GirlCafeGun-Remake\")
    found += sorted(glob.glob(os.path.join(REPO, "repos", "GirlCafeGun-Remake*", "release", "client")),
                    key=lambda c: os.path.basename(os.path.dirname(os.path.dirname(c))))
    return next((os.path.abspath(c) for c in found if c and os.path.isfile(os.path.join(c, "asset_tools.py"))), None)

SEED = 0x166920ED     # Game.BundleEncrypt of setting.u (the same routine as tools/story-editor)
PREFIX = "assets/_game/settinggen/"
TEXT_TABLES = ("girl/girlinfo.txt", "girl/spinesuit.txt", "girl/suit.txt", "live2d/action.txt",
               "live2d/sequence.txt", "live2d/motions.txt", "live2d/look_at.txt")
CARDS = "item/charactercard.txt"
FORMAT = 1            # bump when the written files change


def swap(data):
    """Game.BundleEncrypt; the routine is its own inverse."""
    d = bytearray(data)
    for i in range(2, len(d), 4):
        j = i - 1
        if SEED % j < j // 3:
            d[j], d[i] = d[i], d[j]
    return bytes(d)


def load_env(data):
    import contextlib
    import io
    import UnityPy
    # A failed plain try on an encrypted bundle makes UnityPy print "Error parsing file ..."
    # before it raises. The message is noise here: the swapped copy is tried next.
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            env = UnityPy.load(data)
        if env.objects:
            return env
    except Exception:
        pass
    return UnityPy.load(swap(data))


def text_tables(setting_bytes, wanted):
    """{relative path: text} of the wanted TextAssets of setting.u."""
    env = load_env(setting_bytes)
    path_of = {obj.path_id: path.lower() for path, obj in env.container.items()}
    out = {}
    for o in env.objects:
        if o.type.name != "TextAsset":
            continue
        rel = path_of.get(o.path_id, "")[len(PREFIX):] if path_of.get(o.path_id, "").startswith(PREFIX) else ""
        if rel not in wanted:
            continue
        s = o.read().m_Script
        b = s.encode("utf-8", "surrogateescape") if isinstance(s, str) else bytes(s)
        if b.startswith(b"\xef\xbb\xbf"):
            b = b[3:]
        try:
            out[rel] = b.decode("utf-8")
        except UnicodeDecodeError:
            out[rel] = b.decode("gbk", "replace")
    return out


def lang_table(lang_bytes):
    """lang.u (one FileLangContent: a key array and a value array) -> {key: text}."""
    env = load_env(lang_bytes)
    o = next((o for o in env.objects if o.type.name == "MonoBehaviour"), None)
    if o is None:
        raise ValueError("lang.u: no language object")
    d = o.get_raw_data()

    def rstr(pos):
        n = struct.unpack_from("<i", d, pos)[0]
        pos += 4
        return d[pos:pos + n], pos + (n + 3) // 4 * 4

    _, pos = rstr(28)
    arrays = []
    while pos + 4 <= len(d) and len(arrays) < 2:
        n = struct.unpack_from("<i", d, pos)[0]
        pos += 4
        arr = []
        for _ in range(n):
            s, pos = rstr(pos)
            arr.append(s.decode("utf-8", "surrogateescape"))
        arrays.append(arr)
    if len(arrays) != 2 or len(arrays[0]) != len(arrays[1]):
        raise ValueError("lang.u: unexpected layout")
    return dict(zip(arrays[0], arrays[1]))


def card_rows(setting_bytes, apk):
    """Rows of the CharacterCard table, decoded with Remake's asset_tools (needs the release APK)."""
    client = client_dir()
    if not client:
        raise FileNotFoundError("release/client/asset_tools.py not found (set GCG_CLIENT_DIR to the Remake release/client folder)")
    if client not in sys.path:
        sys.path.insert(0, client)
    import asset_tools
    asset_tools.configure(apk)
    _, raw, _, _ = asset_tools.unity.decode(setting_bytes)
    return asset_tools.typed_tables(raw, {"CharacterCard"})["CharacterCard"]["value"]["list"]


def write_rows(path, rows):
    """A tab table with one header line, the way catalog.read_table reads it."""
    keys = list(rows[0]) if rows else []

    def cell(v):
        return json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else str(v)

    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\t".join(keys) + "\n")
        for r in rows:
            f.write("\t".join(cell(r.get(k, "")).replace("\t", " ").replace("\n", " ") for k in keys) + "\n")


def stamp(path):
    if not path or not os.path.isfile(path):
        return None
    st = os.stat(path)
    return [os.path.abspath(path), st.st_size, int(st.st_mtime)]


def materialize(data, out, apk=None, log=None):
    """Write the tables of the game data folder `data` (and the card table, with `apk`) into `out`; skip the work
    when the input files did not change. Returns `out`. Notes (no card table, missing files) go to `log`."""
    log = log or (lambda s: None)
    setting, lang = os.path.join(data, "setting.u"), os.path.join(data, "lang.u")
    # "client": a table written while the card reader was missing is written again once the reader is found
    want = {"format": FORMAT, "setting": stamp(setting), "lang": stamp(lang), "apk": stamp(apk),
            "client": client_dir()}
    marker = os.path.join(out, "stamp.json")
    try:
        with open(marker, encoding="utf-8") as f:
            if json.load(f) == want:
                return out
    except (OSError, ValueError):
        pass
    os.makedirs(out, exist_ok=True)
    if want["setting"]:
        with open(setting, "rb") as f:
            sb = f.read()
        for rel, text in text_tables(sb, set(TEXT_TABLES)).items():
            p = os.path.join(out, *rel.split("/"))
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, "w", encoding="utf-8", newline="\n") as f:
                f.write(text)
        cards = os.path.join(out, *CARDS.split("/"))
        if os.path.exists(cards):
            os.remove(cards)          # from an earlier run with another (or no) APK
        if want["apk"]:
            try:
                os.makedirs(os.path.dirname(cards), exist_ok=True)
                write_rows(cards, card_rows(sb, apk))
            except Exception as e:   # an APK of another release, or no release/client next to the tool
                log("card table not read (%s: %s); card models are listed without card names" % (type(e).__name__, e))
        else:
            log("no --apk: card models are listed without card names")
    else:
        log("no setting.u in %s: names and in-game behaviour are missing" % data)
    if want["lang"]:
        with open(lang, "rb") as f:
            table = lang_table(f.read())
        with open(os.path.join(out, "lang.json"), "w", encoding="utf-8") as f:
            json.dump(table, f, ensure_ascii=False)
    with open(marker, "w", encoding="utf-8") as f:
        json.dump(want, f)
    return out
