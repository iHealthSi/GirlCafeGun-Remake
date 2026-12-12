"""GCG-1: the 2017 client 少女咖啡枪 1.12.1 (Qihoo CN build with the 章鱼Zhangfish offline mod).

  extract    every text of the APK -> a text file (units, scenes, nav) that the story editor shows as "GCG-1"
  match      English lines of the later game for the same Chinese line -> an official-match file
  translate  Chinese -> English with a local model (llama-swap, OpenAI API) -> a translation file (resumable)
  patch      an English copy of the APK: tables, Lua, UI prefabs, C# strings, button and label pictures
             (gcg1_ui_art.py: needs numpy and OpenCV), the gacha draw (gcg1_hooks.py); DebugEditor LAN port closed;
             signed
  check      re-reads a patched APK and counts what is still Chinese
  art        talk backgrounds, CGs, music (FSB5) and Live2D character poses (the game's own Live2D runtime, l2d_dump) -> <dir>/art

The APK is yours to supply (--apk). <dir> = GCG1_DIR, else dist/gcg1 of the offline checkout when it exists, else
tools/gcg1/work (ignored). All outputs are game-derived: keep them there, never commit them. The story editor runs
extract, match, translation_pack.py unpack and art itself when you give it --gcg1-apk (see its README).
"""
import argparse
import collections
import hashlib
import json
import os
import re
import struct
import sys
import time
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import gcg1_bundle as gb  # noqa: E402
import luajit_strings as lj  # noqa: E402

TEXT_VERSION = 2   # 2: scenes gcg1/orphan/... (stories that no talk script plays)
HAN = re.compile("[㐀-䶿一-鿿]")
TYPE_TOKEN = re.compile(r"(?:INT|STR|NUL|NULL|FLOAT|BOOL|LONG|DOUBLE|BYTE|SHORT|UINT|ULONG)(?:ARR\d*)?|[A-Z]+ARR\d*|[A-Z]{2,12}")

# talk script -> its language table
TALK_LANG = {"aojiao": "aojiao", "baozi": "baozi", "bingjiao": "bingjiao", "sanwu": "sanwu", "wunv": "wunv",
             "yujie": "yujie", "coffee": "talkcoffee", "custom": "talkcustom", "fighting": "fightingtalk",
             "level": "talk", "onlineevent": "talkonlineevent"}
GIRLS = ["aojiao", "sanwu", "yujie", "wunv", "baozi", "bingjiao"]
SLOTS = {"LeftNpc": -0.5, "MiddleNpc": 0, "RightNpc": 0.5}   # talk character slots -> x in half-screens
# files whose text must stay as it is in the game (word filter, random name parts)
NO_PATCH = {"language/textfilter.txt", "player/playername.txt"}
NO_TRANSLATE = {"language/textfilter.txt"}
DEV_FILES = re.compile(r"(readme|说明|配置说明|_test\.txt$|/test/)", re.I)
CHUNK = 300
ORPHAN_GAP = 3       # blank rows a story run of a dialogue table may skip
ORPHAN_MIN = 8       # fewer lines that no talk script plays stay in the table lists


def default_dir():
    """Where the GCG-1 files go: GCG1_DIR, else dist/gcg1 of the offline checkout when it exists, else tools/gcg1/work."""
    if os.environ.get("GCG1_DIR"):
        return os.environ["GCG1_DIR"]
    off = os.path.join(ROOT, "dist", "gcg1")
    return off if os.path.isdir(off) else os.path.join(HERE, "work")


def existing(path):
    """A default that only counts when the file is there (the offline checkout's own copies)."""
    return path if os.path.exists(path) else None


def has_han(s):
    return bool(s) and bool(HAN.search(s))


def log(*a):
    print(*a, flush=True)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def decode_table(b):
    """-> (text, bom) of a table file; text keeps its line endings."""
    bom = b.startswith(b"\xef\xbb\xbf")
    return b[3 if bom else 0:].decode("utf-8", "surrogateescape"), bom


def table_lines(text):
    """-> list of (line without ending, ending) so a patch can write the file back byte for byte."""
    out = []
    for m in re.finditer(r"([^\r\n]*)(\r\n|\n|\r|$)", text):
        if m.group(0) == "" and m.end() == len(text):
            break
        out.append((m.group(1), m.group(2)))
    return out


def is_type_row(cells):
    vals = [c.strip() for c in cells if c.strip()]
    return len(vals) >= 2 and sum(1 for c in vals if TYPE_TOKEN.fullmatch(c)) >= len(vals) * 0.8


# ------------------------------------------------------------------ extract
class Extract:
    def __init__(self, apk):
        self.apk = apk
        self.units = collections.OrderedDict()   # key -> unit
        self.scenes = collections.OrderedDict()  # sid -> scene
        self.nav = []                            # [{"part", "title", "titleKey", "scenes": [{"id", "label", "labelKey"}]}]
        self.lang = {}                           # language table stem -> {Index: key}
        self.used = set()                        # keys a story scene shows

    def unit(self, key, zh, src, file, at=None, visible=True, label="", official=None, patch=True, translate=True):
        n = 2
        base = key
        while key in self.units:
            key = "%s~%d" % (base, n)
            n += 1
        u = {"zh": zh, "src": src, "file": file, "label": label}
        if at is not None:
            u["at"] = at
        if not visible:
            u["dev"] = True
        if not patch or file in NO_PATCH or not visible:
            u["noPatch"] = True
        if not translate or file in NO_TRANSLATE:
            u["noTranslate"] = True
        if official:
            u["official"] = official
        self.units[key] = u
        return key

    # ---- setting.u tables
    def tables(self):
        env, _ = gb.load(self.apk, gb.SETTING)
        files = gb.text_assets(env, gb.SETTING_PREFIX)
        log("setting.u: %d text assets" % len(files))
        self.files = files
        lang_files, typed, other = [], [], []
        for rel in sorted(files):
            if rel.startswith("language/") and rel.count("/") == 1 and rel.endswith(".txt"):
                text, _ = decode_table(files[rel])
                head = text.split("\n", 1)[0].rstrip("\r").split("\t")
                if "Chinese" in head:
                    lang_files.append(rel)
                    continue
            if rel.startswith("npc/talk/talk_") and rel[len("npc/talk/talk_"):-4] in TALK_LANG:
                continue
            (typed if rel.endswith(".txt") else other).append(rel)
        for rel in lang_files:
            self.lang_table(rel)
        for rel in typed:
            self.typed_table(rel)
        for rel in other:
            self.other_file(rel)

    def lang_table(self, rel):
        stem = rel[len("language/"):-4]
        text, _ = decode_table(self.files[rel])
        lines = table_lines(text)
        head = lines[0][0].split("\t")
        iz, ii = head.index("Chinese"), head.index("Index") if "Index" in head else 0
        ie = head.index("English") if "English" in head else None
        idx = self.lang.setdefault(stem, {})
        for li, (line, _) in enumerate(lines[1:], 1):
            r = line.split("\t")
            index = r[ii].strip() if ii < len(r) else ""
            if index and iz < len(r) and r[iz].strip() and not has_han(r[iz]):     # "……", "OK": shown, nothing to translate
                idx.setdefault(index, self.unit("gcg1.%s.%s" % (stem, index), r[iz], "lang", rel, [rel, li, iz],
                                                label=index, patch=False, translate=False))
            for ci, c in enumerate(r):
                if not has_han(c):
                    continue
                if ci == iz and index:
                    off = r[ie].strip() if ie is not None and ie < len(r) and r[ie].strip() and not has_han(r[ie]) else None
                    k = self.unit("gcg1.%s.%s" % (stem, index), c, "lang", rel, [rel, li, ci], label=index, official=off)
                    idx.setdefault(index, k)
                elif ci == iz:
                    self.unit("gcg1.%s.L%d" % (stem, li), c, "lang", rel, [rel, li, ci], label="line %d" % li,
                              patch=False)
                else:
                    name = head[ci] if ci < len(head) and head[ci] else "#%d" % ci
                    self.unit("gcg1.%s.%s.%s" % (stem, index or "L%d" % li, name), c, "table", rel, [rel, li, ci],
                              visible=False, label="%s · %s" % (index or "line %d" % li, name))

    def typed_table(self, rel):
        text, _ = decode_table(self.files[rel])
        if not has_han(text):
            return
        lines = table_lines(text)
        rows = [l.split("\t") for l, _ in lines]
        dev_file = bool(DEV_FILES.search(rel))
        if rows and is_type_row(rows[0]) and len(rows) > 2:
            types, names, first = rows[0], rows[2], 3
        else:                       # no type row: a language table with other columns, else notes and readme files
            types, names, first = [], rows[0] if rows else [], 1
            dev_file = dev_file or not rel.startswith("language/")
        stem = rel[:-4]
        for li in range(first, len(rows)):
            r = rows[li]
            rid = r[0].strip() if r and re.fullmatch(r"[\w.\-]+", r[0].strip() or "") else ""
            for ci, c in enumerate(r):
                if not has_han(c):
                    continue
                name = names[ci].strip() if ci < len(names) and names[ci].strip() else "#%d" % ci
                typ = types[ci].strip().upper() if ci < len(types) else ""
                visible = not dev_file and (typ not in ("NUL", "NULL", "") if types else True)
                self.unit("gcg1.t.%s.L%d.%s" % (stem, li, name), c, "table", rel, [rel, li, ci], visible=visible,
                          label="%s · %s" % (rid or "line %d" % li, name))

    def other_file(self, rel):
        b = self.files[rel]
        try:
            text = b.decode("utf-8-sig")
        except UnicodeDecodeError:
            return
        if not has_han(text):
            return
        stem = rel.rsplit(".", 1)[0]
        for li, line in enumerate(text.splitlines()):
            for m in re.finditer(r'//\s*(.*)$|"((?:[^"\\]|\\.)*)"', line):
                s = (m.group(1) or m.group(2) or "").strip()
                if has_han(s):
                    self.unit("gcg1.t.%s.L%d.%d" % (stem, li, m.start()), s, "table", rel, None, visible=False,
                              label="line %d" % li)

    # ---- dialogue scripts
    def speaker(self, name):
        name = (name or "").strip()
        if name in ("", "pangbai", "-1", "-3"):
            return ""
        if name == "player":
            return "playername"
        k = self.lang.get("npcinfo", {}).get(name)
        return k or name

    def talk_scripts(self):
        """-> {talk file stem: OrderedDict(TalkId -> scene id)}"""
        out = {}
        for stem, lstem in TALK_LANG.items():
            rel = "npc/talk/talk_%s.txt" % stem
            if rel not in self.files:
                continue
            text, _ = decode_table(self.files[rel])
            lines = table_lines(text)
            head = lines[0][0].split("\t")
            ix = {}
            for i, n in enumerate(head):
                if n.strip() and n.strip() not in ix:
                    ix[n.strip()] = i
            inline = [i for i, n in enumerate(head) if not n.strip() and i > ix.get("MessageId", 0)]
            msg = self.lang.get(lstem, {})

            def cell(r, name):
                i = ix.get(name)
                return r[i].strip() if i is not None and i < len(r) else ""

            talks = collections.OrderedDict()
            cur = None
            for li, (line, _) in enumerate(lines[1:], 1):
                r = line.split("\t")
                tid, step = cell(r, "TalkId"), cell(r, "StepId")
                if tid and (not re.fullmatch(r"[\x21-\x7e]+", tid) or tid.startswith("ID") or tid == "Id"):
                    continue
                if tid:
                    cur = talks.setdefault(tid, [])
                if cur is None or not re.fullmatch(r"-?\d+", step or "x"):
                    continue
                cur.append((li, r))
            hits = miss = 0
            ids = collections.OrderedDict()
            for tid, steps in talks.items():
                sid = "gcg1/talk/%s/%s" % (stem, tid)
                sections, h, m = self.talk_scene(stem, tid, steps, cell, msg, inline)
                hits += h
                miss += m
                title = msg.get("Title.%s" % tid)
                self.scenes[sid] = {"kind": "talk", "sections": sections, "keys": scene_keys(sections),
                                    "titleKey": title}
                ids[tid] = sid
            log("talk_%s: %d scenes, %d lines, %d MessageIds with no row in %s" % (stem, len(talks), hits, miss, lstem))
            out[stem] = ids
        return out

    def talk_scene(self, stem, tid, steps, cell, msg, inline):
        order = [int(cell(r, "StepId")) for _, r in steps]
        targets = set()
        for i, (li, r) in enumerate(steps):
            nxt = cell(r, "NextStepId")
            if re.fullmatch(r"-?\d+", nxt) and (i + 1 >= len(order) or int(nxt) != order[i + 1]):
                targets.add(int(nxt))
            for c in ("Choice1", "Choice2", "Choice3", "Choice4"):
                m = re.match(r"(-?\d+)\s*:", cell(r, c))
                if m:
                    targets.add(int(m.group(1)))
        sections = []
        sec = None
        hits = miss = 0
        last_bg = last_music = None
        slots = dict.fromkeys(SLOTS)                     # slot -> (npc, expression) on screen
        for i, (li, r) in enumerate(steps):
            n = order[i]
            force = False                                # a jump target starts with the whole picture again
            if sec is None or n in targets:
                force = sec is not None
                sec = {"name": "Step %d" % n, "steps": []}
                sections.append(sec)
            add = sec["steps"].append
            bg = cell(r, "BgImg")
            if bg and bg != last_bg or force and last_bg:
                last_bg = bg or last_bg
                add({"t": "img", "op": "hide", "n": "bg"} if last_bg == "-1" else
                    {"t": "img", "op": "load", "n": "bg", "p": "gcg1/" + os.path.splitext(last_bg.replace("\\", "/").lower())[0], "full": True})
            # LeftNpc / MiddleNpc / RightNpc "npc:Eexpression": every row names who is on screen; an empty row clears
            # the screen unless Remember is 1; "npc:" keeps the expression the slot had  [INFER from the table rows]
            names = {s: cell(r, s) for s in SLOTS}
            if any(names.values()) or cell(r, "Remember") != "1":
                for s in SLOTS:
                    v, was = names[s], slots[s]
                    now = None
                    if v:
                        npc, _, e = v.partition(":")
                        npc, e = npc.strip().lower(), e.strip()
                        e = e[1:].lower() if e[:1] in "Ee" and len(e) > 1 else (was[1] if was and was[0] == npc else "")
                        now = (npc, e)
                    if now != was or force:
                        add({"t": "img", "op": "load", "n": "g1" + s[0], "g1": list(now), "x": SLOTS[s], "o": 5} if now else
                            {"t": "img", "op": "hide", "n": "g1" + s[0]})
                    slots[s] = now
            elif force:
                for s in SLOTS:
                    if slots[s]:
                        add({"t": "img", "op": "load", "n": "g1" + s[0], "g1": list(slots[s]), "x": SLOTS[s], "o": 5})
            music = cell(r, "MusicId")
            if music and music != last_music:
                add({"t": "note", "x": "music " + music})
                last_music = music
            black = cell(r, "ShowBlackScreenText")
            if black:
                k = msg.get(black)
                if k:
                    add({"t": "title", "k": k})
                    self.used.add(k)
                elif has_han(black):
                    add({"t": "title", "k": self.unit("gcg1.talk_%s.%s.%d.black" % (stem, tid, n), black, "table",
                                                      "npc/talk/talk_%s.txt" % stem, None, visible=False)})
            mid = cell(r, "MessageId")
            if mid:
                k = msg.get(mid)
                if not k:
                    miss += 1
                    zh = next((r[c] for c in inline if c < len(r) and has_han(r[c])), "")
                    if zh:
                        k = self.unit("gcg1.talk_%s.%s.%d" % (stem, tid, n), zh, "table", "npc/talk/talk_%s.txt" % stem,
                                      None, visible=False, label=mid + " (no row: designer copy)")
                else:
                    hits += 1
                if k:
                    self.used.add(k)
                    add({"t": "line", "sp": self.speaker(cell(r, "TalkNpcName")), "k": k})
            opts = []
            for c in ("Choice1", "Choice2", "Choice3", "Choice4"):
                m = re.match(r"(-?\d+)\s*:\s*(.+)$", cell(r, c))
                if m:
                    k = msg.get(m.group(2).strip())
                    if k:
                        self.used.add(k)
                        opts.append({"k": k, "to": "Step %s" % m.group(1)})
            if opts:
                add({"t": "choice", "opts": opts})
            if cell(r, "IsEnd") == "1":
                add({"t": "note", "x": "end of the scene"})
                continue
            nxt = cell(r, "NextStepId")
            if re.fullmatch(r"-?\d+", nxt) and int(nxt) in targets and not opts:
                add({"t": "goto", "to": "Step %s" % nxt})
        return sections, hits, miss

    def orphan_stories(self):
        """Dialogue tables keep whole stories that no talk script plays any more: talk.txt Msg.1001-1122 is the
        Christmas phantom thief story of event 200 (activities/eventchapter.txt LimitedTimeTalkLevel stages), whose
        talk_level rows 200_1_* were later rewritten to play Msg.2001+. -> scenes of the runs of such lines, in table
        order, one section per title row (a row with a Chinese cell and no Index). No speaker: the rows have none.
        -> [(scene id, title key or None, first message id)]"""
        out = []
        for lstem in TALK_LANG.values():
            rel = "language/%s.txt" % lstem
            rows = [(u["at"][1], k) for k, u in self.units.items()
                    if u["file"] == rel and u.get("at") and not u.get("dev") and k not in self.used]
            runs, cur, last = [], None, None
            for li, k in sorted(rows):
                mid = k[len("gcg1.%s." % lstem):]
                title = re.fullmatch(r"L\d+", mid) is not None
                if not title and not mid.startswith("Msg."):
                    cur = None
                    continue
                if cur is None or li - last > ORPHAN_GAP:
                    cur = [{"title": None, "keys": []}]
                    runs.append(cur)
                elif title and (cur[-1]["keys"] or cur[-1]["title"]):
                    cur.append({"title": None, "keys": []})
                if title:
                    cur[-1]["title"] = k
                else:
                    cur[-1]["keys"].append(k)
                last = li
            for secs in runs:
                secs = [s for s in secs if s["keys"]]
                if sum(len(s["keys"]) for s in secs) < ORPHAN_MIN:
                    continue
                run = {"secs": secs}
                first = secs[0]["keys"][0]
                fid = first[len("gcg1.%s." % lstem):]
                sid = "gcg1/orphan/%s/%s" % (lstem, fid)
                sections = []
                for i, s in enumerate(run["secs"]):
                    steps = ([{"t": "title", "k": s["title"]}] if s["title"] else []) + \
                            [{"t": "line", "sp": "", "k": k} for k in s["keys"]]
                    sections.append({"name": "Part %d" % (i + 1), "steps": steps})
                    self.used.update(s["keys"] + ([s["title"]] if s["title"] else []))
                self.scenes[sid] = {"kind": "talk", "sections": sections, "keys": scene_keys(sections),
                                    "titleKey": run["secs"][0]["title"]}
                out.append((sid, run["secs"][0]["title"], fid))
        log("stories with no talk script: %d scenes" % len(out))
        return out

    # ---- lua.u
    def lua(self):
        env, _ = gb.load(self.apk, gb.LUA)
        files = gb.text_assets(env, gb.LUA_PREFIX)
        per = collections.OrderedDict()
        for rel in sorted(files):
            b = files[rel]
            if b[:3] != b"\x1bLJ":
                continue
            d = lj.Dump(b)
            keys = []
            for cid, s in d.strings():
                try:
                    u = s.decode("utf-8")
                except UnicodeDecodeError:
                    continue
                if not has_han(u):
                    continue
                tab_key = False
                m = re.match(r"(\d+)\.(\d+)\.t(\d+)$", cid)
                if m:
                    it = d.protos[int(m.group(1))][1][int(m.group(2))]
                    na = it[1][0]
                    tab_key = int(m.group(3)) >= na and (int(m.group(3)) - na) % 2 == 0
                stem = rel.replace(".lua.bytes", "").replace(".bytes", "")
                keys.append(self.unit("gcg1.lua.%s.%s" % (stem, cid), u, "lua", rel, [rel, cid],
                                      label="%s %s" % (stem.rsplit("/", 1)[-1], cid), patch=not tab_key))
            if keys:
                per[rel] = keys
        log("lua.u: %d scripts with Chinese, %d strings" % (len(per), sum(len(v) for v in per.values())))
        return per

    # ---- C# string literals (#US heap of Assembly-CSharp.dll)
    def csharp(self):
        with zipfile.ZipFile(self.apk) as z:
            dll = z.read("assets/bin/Data/Managed/Assembly-CSharp.dll")
        keys = []
        for off, s in us_strings(dll):
            if has_han(s):
                code = len(s) > 2000 or bool(re.search(r"(^|\n)\s*(local |function |--)", s))   # the mod's Lua hook source
                keys.append(self.unit("gcg1.cs.%d" % off, s, "cs", "Assembly-CSharp.dll", ["Assembly-CSharp.dll", off],
                                      label="string #%d" % off, visible=not code, translate=not code))
        log("Assembly-CSharp.dll: %d Chinese string literals" % len(keys))
        return keys

    # ---- UI prefabs and scenes (assets/bin/Data serialized files)
    def ui(self):
        import UnityPy
        per = collections.OrderedDict()
        with zipfile.ZipFile(self.apk) as z:
            names = [n for n in z.namelist() if n.startswith("assets/bin/Data/") and "/" not in n[16:]
                     and not n.endswith((".dll", ".resource", ".resS"))]
            for n in sorted(names):
                b = z.read(n)
                if not HAN_UTF8.search(b):
                    continue
                try:
                    env = UnityPy.load(b)
                except Exception:
                    continue
                for f in env.files.values():
                    objs = getattr(f, "objects", None)
                    if not isinstance(objs, dict):
                        continue
                    for pid, obj in objs.items():
                        if obj.type.name != "MonoBehaviour":
                            continue
                        raw = obj.get_raw_data()
                        found = ui_strings(raw)
                        if not found:
                            continue
                        go = gameobject_name(objs, raw)
                        for off, s in found:
                            k = self.unit("gcg1.ui.%s.%d.%d" % (n[16:], pid, off), s, "ui", n[16:], [n[16:], pid, off],
                                          label=go or "object %d" % pid)
                            per.setdefault(n[16:], []).append(k)
        log("UI files: %d with Chinese, %d strings" % (len(per), sum(len(v) for v in per.values())))
        return per

    # ---- scenes and nav
    def list_scenes(self, base, keys, title, part, label=None, title_key=None):
        """Table rows as list scenes of at most CHUNK lines."""
        out = []
        for i in range(0, len(keys), CHUNK):
            part_keys = keys[i:i + CHUNK]
            sid = "%s/%d" % (base, i // CHUNK + 1) if len(keys) > CHUNK else base
            steps = [{"t": "text", "k": k, "cmd": self.units[k]["label"] or k.rsplit(".", 1)[-1]} for k in part_keys]
            self.scenes[sid] = {"kind": "list", "sections": [{"name": title, "steps": steps}], "keys": list(part_keys)}
            lab = label or title
            if len(keys) > CHUNK:
                lab = "%s (%d-%d)" % (lab, i + 1, i + len(part_keys))
            out.append({"id": sid, "label": lab})
        return out

    def build_nav(self, talks, lua, cs, ui, orphans=()):
        units = self.units
        nav = self.nav

        def group(part, title, scenes, title_key=None):
            if scenes:
                nav.append({"part": part, "title": title, "titleKey": title_key, "scenes": scenes})

        def sc(sid, label, label_key=None):
            return {"id": sid, "label": label, "labelKey": label_key}

        # main story: stage scenes (talk_level) and stage battle talk (talk_fighting), by chapter and stage
        stages = collections.defaultdict(list)
        for tid, sid in talks.get("level", {}).items():
            m = re.match(r"(\d+)_(\d+)_(\d+)", tid)
            key = (int(m.group(1)), int(m.group(2))) if m else (999, 0)
            stages[key].append((0, tid, sid, "Story " + tid, self.scenes[sid].get("titleKey")))
        for tid, sid in talks.get("fighting", {}).items():
            m = re.match(r"(\d+)_(\d+)_(\d+)", tid)
            key = (int(m.group(1)), int(m.group(2))) if m else (999, 0)
            stages[key].append((1, tid, sid, "During the stage " + tid, None))
        chapters = collections.defaultdict(list)
        for (ch, st), items in sorted(stages.items()):
            for _, tid, sid, lab, tk in sorted(items):
                chapters[ch].append(sc(sid, ("Stage %d-%d: " % (ch, st)) + lab, tk))
        for ch in sorted(chapters):
            group("Main story", "Chapter %d" % ch if ch < 100 else "Event stages (%d)" % ch, chapters[ch],
                  self.lang.get("chapterdesc", {}).get("chapter%d" % ch))
        # chapter and stage descriptions
        cd = [k for k in units if k.startswith("gcg1.chapterdesc.")]
        group("Main story", "Chapter and stage texts", self.list_scenes("gcg1/list/chapterdesc", cd, "Chapter and stage texts", "Main story"))
        # girl stories
        for g in GIRLS:
            ids = talks.get(g, {})
            name_key = self.lang.get("npcinfo", {}).get(g)
            group("Girl stories", g, [sc(sid, "Episode %s" % tid, self.scenes[sid].get("titleKey")) for tid, sid in ids.items()],
                  name_key)
        # cafe, special and online event scenes
        group("Cafe", "Cafe scenes", [sc(sid, "Cafe scene %s" % tid, self.scenes[sid].get("titleKey"))
                                      for tid, sid in talks.get("coffee", {}).items()])
        group("Special stories", "Birthdays, holidays, awakening", [sc(sid, tid, self.scenes[sid].get("titleKey"))
                                                                    for tid, sid in talks.get("custom", {}).items()])
        group("Special stories", "Online events", [sc(sid, tid, self.scenes[sid].get("titleKey"))
                                                   for tid, sid in talks.get("onlineevent", {}).items()])
        group("Special stories", "Stories that no talk script plays",
              [sc(sid, "Story %s (%s)" % (fid, sid.split("/")[2]), tk) for sid, tk, fid in orphans])
        # language tables: lines no scene shows
        lang_groups = [
            ("In-stage lines", "level_"), ("Cafe", "coffeesceneconfig"), ("Cafe", "live2dtalk"), ("Cafe", "l2dgift"),
            ("Items and skills", "item"), ("Items and skills", "mask"), ("Items and skills", "monstername"),
            ("Items and skills", "stargolddes"), ("UI text", "uitipcharacters"), ("UI text", "normal"),
            ("UI text", "loadingtips"), ("UI text", "processerlanguage"), ("UI text", "randomtip"),
            ("UI text", "eventmapclimbdesc"), ("UI text", "onlinelevels_text"), ("Characters", "npcinfo")]
        done = set()
        by_file = collections.defaultdict(list)
        for k, u in units.items():
            by_file[u["file"]].append(k)
        for rel in sorted(by_file):
            if not rel.startswith("language/") or rel.count("/") != 1:
                continue
            stem = rel[len("language/"):-4]
            keys = [k for k in by_file[rel] if k not in self.used and not units[k].get("dev")]
            if not keys:
                continue
            part = next((p for p, s in lang_groups if stem == s or (s.endswith("_") and stem.startswith(s))), None)
            if part is None:
                part = "Dialogue lines no scene shows" if stem in TALK_LANG.values() else "Other text tables"
            label = stem if part != "Dialogue lines no scene shows" else "%s (lines no scene uses)" % stem
            group(part, label, self.list_scenes("gcg1/list/lang/" + stem, keys, stem, part, label))
            done.add(rel)
        # typed tables, by folder
        folders = collections.OrderedDict([
            ("chapter/", "Stages and bosses"), ("activities/", "Events and activities"), ("coffee/", "Cafe"),
            ("coffeediy/", "Cafe"), ("processer/", "Commissions"), ("missions/", "Missions"), ("guide/", "Guides and tips"),
            ("item/", "Items and skills"), ("tujian/", "Items and skills"), ("skill/", "Items and skills"),
            ("language/chinese/", "Items and skills"), ("npc/", "Characters"), ("guild/", "Clubs"), ("shop/", "Shops"),
            ("purchase/", "Shops"), ("player/", "Player"), ("cooperate/", "Stages and bosses"),
            ("haitang/", "Events and activities"), ("hunting/", "Events and activities"), ("parkour/", "Events and activities")])
        dev = [k for k, u in units.items() if u.get("dev") and k not in self.used]
        for rel in sorted(by_file):
            if rel in done or any(units[k]["src"] != "table" for k in by_file[rel]):
                continue
            keys = [k for k in by_file[rel] if not units[k].get("dev") and k not in self.used]
            if not keys:
                continue
            part = next((p for f, p in folders.items() if rel.startswith(f)), "Other tables")
            stem = rel.rsplit(".", 1)[0]
            group(part, stem, self.list_scenes("gcg1/list/t/" + stem, keys, stem, part))
        # code and UI
        lua_keys = [k for keys in lua.values() for k in keys]
        group("UI text", "Lua scripts", self.list_scenes("gcg1/list/lua", lua_keys, "Lua scripts", "UI text"))
        group("UI text", "C# code", self.list_scenes("gcg1/list/cs", [k for k in cs if not units[k].get("dev")],
                                                     "C# string literals", "UI text"))
        ui_keys = [k for keys in ui.values() for k in keys]
        group("UI text", "UI screens (prefabs)", self.list_scenes("gcg1/list/ui", ui_keys, "UI prefab texts", "UI text"))
        # developer notes: columns the game does not load, comments, readme files
        dev_by = collections.OrderedDict()
        for k in dev:
            dev_by.setdefault(units[k]["file"].split("/")[0], []).append(k)
        for top, keys in dev_by.items():
            group("Developer notes (not shown in the game)", top,
                  self.list_scenes("gcg1/list/dev/" + top, keys, top, "Developer notes"))

    def run(self, ui=True):
        t0 = time.time()
        self.tables()
        talks = self.talk_scripts()
        orphans = self.orphan_stories()
        lua = self.lua()
        cs = self.csharp()
        ui_keys = self.ui() if ui else {}
        self.build_nav(talks, lua, cs, ui_keys, orphans)
        zh_chars = sum(len(HAN.findall(u["zh"])) for u in self.units.values())
        uniq = {u["zh"] for u in self.units.values() if not u.get("noTranslate")}
        log("units %d (%d Chinese chars), unique texts %d (%d chars), scenes %d, nav groups %d, %.0fs" % (
            len(self.units), zh_chars, len(uniq), sum(len(HAN.findall(s)) for s in uniq), len(self.scenes),
            len(self.nav), time.time() - t0))
        return {"version": TEXT_VERSION, "apk": {"name": os.path.basename(self.apk), "sha256": sha256_file(self.apk)},
                "units": self.units, "scenes": self.scenes, "nav": self.nav}


HAN_UTF8 = re.compile(rb"[\xe4-\xe9][\x80-\xbf]{2}")


def scene_keys(sections):
    keys = []
    for sec in sections:
        for st in sec["steps"]:
            if st.get("k"):
                keys.append(st["k"])
            for o in st.get("opts", []):
                keys.append(o["k"])
    return list(dict.fromkeys(keys))


def us_strings(dll):
    """-> [(offset in the #US heap, string)] of a .NET assembly."""
    off, size = metadata_streams(dll)["#US"]
    h = dll[off:off + size]
    out = []
    j = 1
    while j < len(h):
        start = j
        ln, j = blob_len(h, j)
        if ln == 0:
            continue
        out.append((start, h[j:j + ln - 1].decode("utf-16-le", "surrogatepass")))
        j += ln
    return out


def blob_len(h, j):
    c = h[j]
    if c & 0x80 == 0:
        return c, j + 1
    if c & 0xC0 == 0x80:
        return ((c & 0x3F) << 8) | h[j + 1], j + 2
    return ((c & 0x1F) << 24) | (h[j + 1] << 16) | (h[j + 2] << 8) | h[j + 3], j + 4


def metadata_streams(dll):
    i = dll.find(b"BSJB")
    ver_len = struct.unpack_from("<I", dll, i + 12)[0]
    p = i + 16 + ver_len
    n = struct.unpack_from("<H", dll, p + 2)[0]
    p += 4
    out = {}
    for _ in range(n):
        off, size = struct.unpack_from("<II", dll, p)
        p += 8
        e = dll.index(b"\0", p)
        out[dll[p:e].decode()] = (i + off, size)
        p = (e + 4) & ~3
    return out


def ui_strings(raw):
    """-> [(offset of the length field, text)] of 4-aligned length-prefixed UTF-8 strings with Chinese in an object."""
    out = []
    pos = 0
    while True:
        m = HAN_UTF8.search(raw, pos)
        if not m:
            return out
        st = m.start()
        found = False
        for s0 in range(st - st % 4, max(3, st - 1024), -4):
            if s0 < 4:
                break
            ln = struct.unpack_from("<I", raw, s0 - 4)[0]
            if st - s0 < ln <= 16384 and s0 + ln <= len(raw):
                try:
                    s = raw[s0:s0 + ln].decode("utf-8")
                except UnicodeDecodeError:
                    continue
                if has_han(s) and all(c.isprintable() or c in "\n\r\t" for c in s):
                    out.append((s0 - 4, s))
                    pos = s0 + ln
                    found = True
                    break
        if not found:
            pos = m.end()


def gameobject_name(objs, raw):
    """The GameObject a MonoBehaviour sits on (its first field is m_GameObject: int32 fileID, int64 pathID)."""
    try:
        fid, pid = struct.unpack_from("<iq", raw, 0)
        go = objs.get(pid) if fid == 0 else None
        return go.read().m_Name if go is not None and go.type.name == "GameObject" else None
    except Exception:
        return None


# ------------------------------------------------------------------ match: official English of the later game
def norm(s):
    s = re.sub(r"<[^>]+>", "", s or "")
    return re.sub(r"[\s　…·~～!！?？,，.。、:：;；\"“”'‘’()（）\[\]【】\-—_]", "", s)


def cmd_match(a):
    sys.path.insert(0, a.story_editor)
    import story_editor as se
    zh = se.lang_table(se.source_table(a.zh))
    en = {}
    for spec in a.en:
        for k, v in se.lang_table(se.table_source(spec)).items():
            if v and not se.is_cjk_text(v):
                en.setdefault(k, v)
    exact, pairs = {}, {}
    for k, v in zh.items():
        if k in en and se.is_cjk_text(v):
            exact.setdefault(v.strip(), en[k])
            pairs.setdefault(norm(v), en[k])
    data = load_json(a.text)
    hits = {}
    for u in data["units"].values():
        z = u["zh"].strip()
        n = norm(z)
        # one or two characters ("日", "高") mean different things in different places: only longer lines
        if z in exact and len(HAN.findall(z)) >= 2:
            hits[u["zh"]] = exact[z]
        elif n and n in pairs and len(n) >= 6:
            hits[u["zh"]] = pairs[n]
    save_json(a.out, {"note": "GCG-1 Chinese text -> English text of the same Chinese line in the later game",
                      "items": hits})
    log("official matches: %d of %d unique texts" % (len(hits), len({u['zh'] for u in data['units'].values()})))


# ------------------------------------------------------------------ translate
# markup the game reads: masked as ⟦n⟧ before the model sees a line, put back after
MARKUP = re.compile(r"<[^<>\n]{1,80}>|%[-+0-9.]*[sdfxXc]|\{\d+\}|\\[nrt]|playername|\[:[^\[\]\n]{1,12}\]|#\w{1,20}#|\$\w+")
MASK = re.compile(r"⟦(\d+)⟧")
GLOSSARY = """Names and terms (use exactly):
洛可可 Rococo; 高奈利亚 Cornelia; 奈乐 Nellie (Cornelia's nickname, NOT Nola); 朱诺·埃蒙斯 / 朱诺 Juno Emmons / Juno;
诺拉·沐恩 / 诺拉 Nola Moon / Nola; 沐恩 Moon (Nola's family name);
可可 Coco (Rococo's nickname); 苏小真 / 小真 Su Xiaozhen / Xiaozhen; 菊理千姬 / 千姬 Kikuri Yuki / Yuki; 旦塔林 Dantalian; 洛老爷 Master Luo;
宫泽管家 Butler Miyazawa; 鹭泽博士 Dr. Sagisawa; 米迦勒上尉 Captain Michael; 斯密特 Schmidt; 弗内乌斯 Forneus;
佛朗哥 Franco; 摩卡 Mocha; 玛奇朵 Macchiato; 拿铁 Latte; 蜘蛛博士 Dr. Spider; 骨鹰 Bone Hawk; 盗宝娘 Treasure Thief;
店长 Manager (the player, who runs the cafe); 咖啡馆 cafe; 委托 commission; 联军 the Allied Forces; 面具怪 the Masked Freak;
钻石 Diamonds; 金币 Gold; 体力 Stamina; 能量 Energy; 关卡 stage; 章节 chapter; 社团 club; 徽章 badge; 好感度 affection."""

SYSTEM = """You translate the Chinese text of the 2017 mobile game 少女咖啡枪 (Girl Cafe Gun) into English for an English release.
The game: cute anime girls fight with guns and work in the player's cafe; the player is the Manager. Dialogue is casual, playful and
in character (Rococo is a tsundere, Cornelia a cold ex-mercenary, Juno an elegant older sister, Kikuri Yuki a shrine maiden,
Su Xiaozhen a cheerful bun-loving girl, Nola Moon a yandere). Write natural, fluent English a native speaker would write,
not a word-for-word gloss. Keep jokes, tone and interjections (……, ~, ！). UI labels and item names: short, Title Case.

%s

Rules:
- The input is a JSON object: "context" and "lines" (id -> {"speaker", "zh"}). Return ONLY a JSON object mapping every id
  to its English text. No notes, no explanations, no Chinese characters in the output.
- Tokens like ⟦1⟧ ⟦2⟧ stand for markup and names: copy every token exactly once, at the matching place.
- Keep the punctuation style: …… becomes "..." or "……"; Chinese quotes become English quotes.
- A line that is a fragment, a number with a unit or a label: translate it as a fragment.""" % GLOSSARY


def mask(s):
    found = []

    def rep(m):
        found.append(m.group(0))
        return "⟦%d⟧" % len(found)
    return MARKUP.sub(rep, s), found


def unmask(s, found):
    return MASK.sub(lambda m: found[int(m.group(1)) - 1] if 0 < int(m.group(1)) <= len(found) else m.group(0), s)


def check_line(masked, found, en):
    if not isinstance(en, str) or not en.strip():
        return "empty"
    if has_han(MASK.sub("", en)):
        return "Chinese left"
    want = collections.Counter(MASK.findall(masked))
    if collections.Counter(MASK.findall(en)) != want:
        return "markup tokens differ"
    return None


def chat(url, model, system, user, max_tokens, timeout=900):
    import urllib.request
    body = {"model": model, "temperature": 0.3, "max_tokens": max_tokens, "messages": [
        {"role": "system", "content": system}, {"role": "user", "content": user}],
        "chat_template_kwargs": {"enable_thinking": False}, "response_format": {"type": "json_object"}}
    req = urllib.request.Request(url.rstrip("/") + "/v1/chat/completions", json.dumps(body).encode("utf-8"),
                                 {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        d = json.loads(r.read().decode("utf-8"))
    msg = d["choices"][0]["message"]
    text = msg.get("content") or ""
    text = re.sub(r"(?s)^.*?</think>", "", text).strip()
    m = re.search(r"(?s)\{.*\}", text)
    return json.loads(m.group(0)) if m else None, d.get("usage", {})


def translate_order(data, official):
    """-> [(zh, speaker or None, context)] of the texts to translate, story first, dev notes last, each text once."""
    units, scenes = data["units"], data["scenes"]
    names = {}
    for k, u in units.items():
        if k.startswith("gcg1.npcinfo.") and k.count(".") == 2:
            names[k] = u["zh"]
    seen = set()
    out = []

    def take(k, sp, ctx):
        u = units.get(k)
        if not u or u.get("noTranslate") or not has_han(u["zh"]) or u["zh"] in seen or u["zh"] in official:
            return
        seen.add(u["zh"])
        out.append((u["zh"], sp, ctx))

    for g in data["nav"]:
        for s in g["scenes"]:
            sc = scenes.get(s["id"])
            if not sc:
                continue
            ctx = "%s / %s / %s" % (g["part"], g["title"], s["label"])
            for sec in sc["sections"]:
                for st in sec["steps"]:
                    sp = st.get("sp")
                    spn = "Manager (the player)" if sp == "playername" else names.get(sp, sp or "Narration") if "sp" in st else None
                    if st.get("k"):
                        take(st["k"], spn if st["t"] == "line" else None,
                             ctx if st["t"] != "text" else "%s, field %s" % (ctx, st.get("cmd", "")))
                    for o in st.get("opts", []):
                        take(o["k"], "Manager (choice)", ctx)
    for k, u in units.items():
        take(k, None, u["file"])
    return out


def cmd_translate(a):
    data = load_json(a.text)
    official = load_json(a.official)["items"] if a.official and os.path.exists(a.official) else {}
    out = load_json(a.out) if os.path.exists(a.out) else {"version": 1, "items": {}, "failed": {}, "models": {}}
    items, failed = out["items"], out.setdefault("failed", {})
    redo = a.redo or []
    order = [x for x in translate_order(data, official)
             if (x[0] not in items or any(r in x[0] for r in redo)) and (a.retry_failed or x[0] not in failed)]
    if a.start:
        order = order[next((i for i, x in enumerate(order) if a.start in x[2]), 0):]
    total_chars = sum(len(HAN.findall(x[0])) for x in order)
    log("to translate: %d texts, %d Chinese chars (done before: %d, failed before: %d, official: %d)" % (
        len(order), total_chars, len(items), len(failed), len(official)))
    t0 = time.time()
    deadline = t0 + a.max_minutes * 60 if a.max_minutes else None
    done_chars = 0
    batches = 0
    i = 0
    while i < len(order):
        if deadline and time.time() > deadline:
            log("time limit reached")
            break
        if a.max_batches and batches >= a.max_batches:
            break
        batch, size = [], 0
        ctx = order[i][2]
        while i < len(order) and len(batch) < a.batch and (not batch or size + len(order[i][0]) <= a.batch_chars) \
                and (not batch or order[i][2].split(" / ")[:2] == ctx.split(" / ")[:2]):
            batch.append(order[i])
            size += len(order[i][0])
            i += 1
        res = translate_batch(a, batch)
        batches += 1
        for zh, en, why in res:
            if en is not None:
                items[zh] = en
                failed.pop(zh, None)
            else:
                failed[zh] = why
        out["models"][a.model] = out["models"].get(a.model, 0) + sum(1 for r in res if r[1] is not None)
        save_json(a.out, out)
        done_chars += sum(len(HAN.findall(x[0])) for x in batch)
        el = time.time() - t0
        rate = done_chars / el if el else 0
        log("[%s] batch %d: %d lines, %d ok, ctx %s | %d/%d chars, %.1f chars/s, ETA %.0f min" % (
            time.strftime("%H:%M:%S"), batches, len(batch), sum(1 for r in res if r[1] is not None), ctx[:60],
            done_chars, total_chars, rate, (total_chars - done_chars) / rate / 60 if rate else 0))
    log("translated %d, failed %d, total done %d" % (len(items), len(failed), len(items)))
    if a.done_marker and i >= len(order):
        with open(a.done_marker, "w") as f:
            f.write("done %s\n" % time.strftime("%Y-%m-%d %H:%M:%S"))


def translate_batch(a, batch, depth=0):
    """-> [(zh, en or None, failure reason)]"""
    lines, masks = {}, {}
    for n, (zh, sp, _) in enumerate(batch, 1):
        m, found = mask(zh)
        masks[str(n)] = (m, found)
        lines[str(n)] = {"zh": m} if not sp else {"speaker": sp, "zh": m}
    user = json.dumps({"context": batch[0][2], "lines": lines}, ensure_ascii=False)
    est = sum(len(x[0]) for x in batch)
    got, err = None, "no JSON in the answer"
    for attempt in range(4):
        try:
            got, _ = chat(a.url, a.model, SYSTEM, user, max_tokens=min(16000, 400 + est * 6))
            break
        except ValueError as e:              # the answer is not JSON: a line problem, retried line by line below
            err = "bad JSON: %s" % e
            break
        except Exception as e:               # server down or a timeout: never mark texts failed for it
            log("  request failed (%d/4): %s" % (attempt + 1, str(e)[:200]))
            if attempt == 3:
                log("the model server does not answer: stopping (exit 3); run again to resume")
                sys.exit(3)
            time.sleep(60)
    res = []
    retry = []
    for n, (zh, sp, ctx) in enumerate(batch, 1):
        m, found = masks[str(n)]
        en = got.get(str(n)) if isinstance(got, dict) else None
        why = check_line(m, found, en) if got is not None else err
        if why is None:
            res.append((zh, unmask(en.strip(), found), None))
        else:
            retry.append(((zh, sp, ctx), why))
    if retry and depth < 2:
        if len(batch) > 1 and len(retry) > 1:
            sub = [r[0] for r in retry]
            half = max(1, len(sub) // 2)
            res += translate_batch(a, sub[:half], depth + 1) + translate_batch(a, sub[half:], depth + 1)
        else:
            res += translate_batch(a, [r[0] for r in retry], depth + 1)
    else:
        res += [(r[0][0], None, r[1]) for r in retry]
    return res


def load_json(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def save_json(p, data, indent=None):
    os.makedirs(os.path.dirname(os.path.abspath(p)), exist_ok=True)
    with open(p + ".tmp", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=indent)
    os.replace(p + ".tmp", p)


def cmd_extract(a):
    data = Extract(a.apk).run(ui=not a.no_ui)
    save_json(a.out, data)
    log("wrote " + a.out)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    d = default_dir()
    apk = existing(os.path.join(ROOT, "Other version", "少女咖啡枪.apk"))
    x = sub.add_parser("extract", help="all text of the APK -> text file")
    x.add_argument("--apk", default=apk, required=not apk, help="your copy of the 2017 APK")
    x.add_argument("--out", default=os.path.join(d, "gcg1-text.json"))
    x.add_argument("--no-ui", action="store_true", help="skip the UI prefab scan (assets/bin/Data)")
    x.set_defaults(fn=cmd_extract)
    m = sub.add_parser("match", help="English lines of the later game for the same Chinese line")
    m.add_argument("--text", default=os.path.join(d, "gcg1-text.json"))
    m.add_argument("--story-editor", default=os.path.join(os.path.dirname(HERE), "story-editor"))
    zh = existing(os.path.join(ROOT, "Other version", "GCG-Offline-v0.1.3.apk"))
    m.add_argument("--zh", default=zh, required=not zh,
                   help="Chinese lang table: lang.u, or an APK/OBB/zip that holds one (Remake 0.1.3; ARCHIVE::MEMBER)")
    en = [f for f in (os.path.join(ROOT, "assets", "obb", "main.10009.com.biligameglobal.girlcafegungp.obb"),
                      os.path.join(ROOT, "assets", "Bundles", "lang.u")) if os.path.exists(f)]
    m.add_argument("--en", nargs="+", default=en or None, required=not en,
                   help="English lang tables (official EN 1.0.9 first; lang.u, or an OBB/APK/zip that holds one)")
    m.add_argument("--out", default=os.path.join(d, "official-en.json"))
    m.set_defaults(fn=cmd_match)
    t = sub.add_parser("translate", help="Chinese -> English with a local model (resumable)")
    t.add_argument("--text", default=os.path.join(d, "gcg1-text.json"))
    t.add_argument("--official", default=os.path.join(d, "official-en.json"))
    t.add_argument("--out", default=os.path.join(d, "translation-en.json"))
    t.add_argument("--url", default="http://127.0.0.1:8081")
    t.add_argument("--model", default="qwen")
    t.add_argument("--batch", type=int, default=24, help="lines per request")
    t.add_argument("--batch-chars", type=int, default=1200, help="Chinese characters per request")
    t.add_argument("--max-minutes", type=float, default=0, help="stop after this many minutes (resume later)")
    t.add_argument("--max-batches", type=int, default=0)
    t.add_argument("--start", default="", help="start at the first text whose context contains this")
    t.add_argument("--retry-failed", action="store_true")
    t.add_argument("--redo", nargs="+", help="translate again every text that contains one of these strings")
    t.add_argument("--done-marker", default="")
    t.set_defaults(fn=cmd_translate)
    jdk = os.environ.get("JAVA_HOME") or existing(r"C:\android-build\jdk\jdk-21.0.13.0.2+1")
    bt = os.environ.get("ANDROID_BUILD_TOOLS") or existing(r"C:\android-build\bt\android-15")
    key = existing(os.path.join(ROOT, ".local", "gcg1-signing")) or os.path.join(d, "signing")
    pa = sub.add_parser("patch", help="an English copy of the APK (signed with our own GCG-1 key)")
    pa.add_argument("--apk", default=apk, required=not apk, help="your copy of the 2017 APK")
    pa.add_argument("--text", default=os.path.join(d, "gcg1-text.json"))
    pa.add_argument("--en", default=os.path.join(d, "translation-en.json"), help="machine translation file")
    pa.add_argument("--official", default=os.path.join(d, "official-en.json"))
    pa.add_argument("--edits", default=os.path.join(os.path.dirname(HERE), "story-editor", "work", "edits.json"),
                    help="story editor edits (gcg1.* keys win over every other text)")
    pa.add_argument("--out", default=os.path.join(d, "apk", "GCG1-1.12.1-en.apk"))
    pa.add_argument("--work", default=os.path.join(d, "apk"))
    pa.add_argument("--skip", nargs="*", choices=["tables", "lua", "cs", "server", "ui", "art"],
                    help="parts to leave as they are (server = the gold at login of the mod's LocalServer.dll)")
    pa.add_argument("--font", default=None, help="TrueType font of the button and label pictures "
                                                 "(default: GCG_FONT_PATH, else Windows Bahnschrift)")
    pa.add_argument("--no-sign", action="store_true")
    pa.add_argument("--keystore", default=os.path.join(key, "gcg1.p12"))
    pa.add_argument("--ks-pass", default=os.path.join(key, "password.txt"), help="file with the keystore password")
    pa.add_argument("--jdk", default=jdk, help="JDK folder (default: JAVA_HOME)")
    pa.add_argument("--build-tools", default=bt, help="Android build-tools folder with zipalign and apksigner "
                                                      "(default: ANDROID_BUILD_TOOLS)")
    pa.set_defaults(fn=lambda a: __import__("gcg1_patch").cmd_patch(a))
    ck = sub.add_parser("check", help="re-read a patched APK: Lua and DLL parse, port stub, Chinese left")
    ck.add_argument("--apk", default=os.path.join(d, "apk", "GCG1-1.12.1-en.apk"))
    ck.add_argument("--text", default=os.path.join(d, "gcg1-text.json"),
                    help="text file of the 2017 APK: the translated table cells must hold no '\"'")
    ck.add_argument("--no-ui", action="store_true")
    ck.add_argument("--out", default="", help="also write the text file of the patched APK here")
    ck.set_defaults(fn=lambda a: __import__("gcg1_patch").cmd_check(a))
    ar = sub.add_parser("art", help="talk backgrounds, CGs, music and Live2D character poses for the story editor")
    ar.add_argument("--apk", default=apk, required=not apk, help="your copy of the 2017 APK")
    ar.add_argument("--out", default=os.path.join(d, "art"))
    ar.add_argument("--work", default=os.path.join(d, "art-work"), help="build folder of the l2d_dump helper, .moc files")
    ar.add_argument("--parts", default="bg,audio,l2d", help="comma list of bg, audio (music and event sounds, FSB5), l2d")
    ar.set_defaults(fn=lambda a: __import__("gcg1_art").export(a.apk, a.out, a.work, tuple(a.parts.split(","))))
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
