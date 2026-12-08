"""Pictures of the 2017 client for the story editor: talk backgrounds and CGs, and the Live2D (Cubism 2) characters.

Backgrounds: globalgamemanagers' ResourceManager maps a Resources path (assets/content/artwork/ui/images/bg/<name>)
to one of the ~26,000 serialized files in assets/bin/Data; the texture is read from there.
Characters: each assets_content_artwork_live2d_<npc>.u holds a model.json, the .moc, textures and expressions. The
game's own runtime (Live2DUnity.dll, from the APK) evaluates the model in the l2d_dump helper (C#), once for the
default pose and once per expression; the story editor draws those meshes.

Output (game-derived: keep it in the GCG-1 folder, never in git):
  <out>/bg/<name>.jpg|png
  <out>/l2d/<npc>/info.json   canvas, texture count, scale, expressions
  <out>/l2d/<npc>/base.json   per mesh: texture, blend, uvs, triangles
  <out>/l2d/<npc>/pose/<expression>.json   draws in order: [mesh, opacity, points]; "_default" = no expression
  <out>/l2d/<npc>/tex<N>.png
  <out>/audio/prefab/music/<name>.fsb, <out>/audio/prefab/other/event/<name>.fsb   FSB5 (Vorbis) of the music and
      event-sound prefabs a talk names; vgmstream decodes them
"""
import io
import json
import os
import re
import shutil
import subprocess
import zipfile

import gcg1_bundle as gb

GGM = "assets/bin/Data/globalgamemanagers"
DATA = "assets/bin/Data/"
BG_PREFIX = "assets/content/artwork/ui/images/bg/"
SOUND_PREFIX = "assets/content/artwork/sound/"
SOUND_DIRS = ("prefab/music/", "prefab/other/event/")
L2D_BUNDLE = re.compile(r"^assets/assets_content_artwork_live2d_([a-z0-9_]+)\.u$")
DUMP_SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "l2d_dump")


def log(*a):
    print(*a, flush=True)


def lenient_json(b):
    """model.json and .exp.json are hand-written: BOM, // comments and trailing commas."""
    t = b.decode("utf-8-sig", "replace")
    t = re.sub(r"(?m)^\s*//.*$", "", t)
    t = re.sub(r",\s*([\]}])", r"\1", t)
    return json.loads(t)


def resource_map(z):
    """-> {resources path: (data member, path id)} from globalgamemanagers."""
    import UnityPy
    env = UnityPy.load(z.read(GGM))
    f = list(env.files.values())[0]
    ext = [e.path for e in f.externals]
    rm = next(o for o in f.objects.values() if o.type.name == "ResourceManager")
    out = {}
    for path, pp in rm.read_typetree()["m_Container"]:
        fid = pp["m_FileID"]
        if fid > 0:
            out[path] = (DATA + ext[fid - 1], pp["m_PathID"])
    return out


def texture_image(z, member, path_id):
    """PIL image of the Texture2D (or the texture of the Sprite) at path_id in a data file."""
    import UnityPy
    env = UnityPy.Environment()
    env.load_file(z.read(member), name=os.path.basename(member))
    names = set(z.namelist())
    for extra in (member + ".resS", member + ".resource"):
        if extra in names:
            env.load_file(z.read(extra), name=os.path.basename(extra), is_dependency=True)
    objs = {o.path_id: o for o in env.objects}
    o = objs.get(path_id)
    if o is None:
        return None
    if o.type.name == "Sprite":
        o = next((x for x in env.objects if x.type.name == "Texture2D"), None)
        if o is None:
            return None
    if o.type.name != "Texture2D":
        return None
    return o.read().image


def save_image(img, base):
    """-> file written: .png when the picture has transparency, else .jpg."""
    alpha = img.mode in ("RGBA", "LA") and img.getchannel("A").getextrema()[0] < 255
    os.makedirs(os.path.dirname(base), exist_ok=True)
    path = base + (".png" if alpha else ".jpg")
    buf = io.BytesIO()
    if alpha:
        img.save(buf, "PNG")
    else:
        img.convert("RGB").save(buf, "JPEG", quality=88)
    with open(path + ".tmp", "wb") as f:
        f.write(buf.getvalue())
    os.replace(path + ".tmp", path)
    return path


def export_backgrounds(z, out, res):
    n = 0
    for path, (member, pid) in sorted(res.items()):
        if not path.startswith(BG_PREFIX):
            continue
        img = texture_image(z, member, pid)
        if img is None:
            log("  no texture: " + path)
            continue
        save_image(img, os.path.join(out, "bg", path[len(BG_PREFIX):]))
        n += 1
    log("backgrounds and CGs: %d" % n)
    return n


def dotnet_sdk_ok(need=10):
    """True when `dotnet --list-sdks` lists an SDK of version `need` or newer (l2d_dump targets net10.0 and rolls
    forward to a newer runtime)."""
    exe = shutil.which("dotnet")
    if not exe:
        return False
    try:
        r = subprocess.run([exe, "--list-sdks"], capture_output=True, text=True, errors="replace", timeout=60)
    except (OSError, subprocess.SubprocessError, ValueError):
        return False
    return any(int(m.group(1)) >= need for m in re.finditer(r"^(\d+)\.", r.stdout or "", re.M))


def build_dumper(z, build):
    """Copies l2d_dump and the APK's Live2DUnity.dll to build/ and builds it there (obj/ and bin/ stay in build/).
    Needs the .NET SDK 10 (dotnet). -> the command that runs it (dotnet bin/L2dDump.dll, on every system)."""
    app = os.path.join(build, "bin", "L2dDump.dll")
    src = [os.path.join(DUMP_SRC, f) for f in ("L2dDump.csproj", "Program.cs")]
    if os.path.exists(app) and all(os.path.getmtime(s) <= os.path.getmtime(app) for s in src):
        return ["dotnet", app]
    if not dotnet_sdk_ok():
        raise SystemExit("Live2D characters need the .NET SDK 10 (dotnet): https://dotnet.microsoft.com/download")
    os.makedirs(build, exist_ok=True)
    for s in src:
        shutil.copy2(s, build)
    managed = os.path.join(build, "managed")
    os.makedirs(managed, exist_ok=True)
    for dll in ("Live2DUnity.dll", "UnityEngine.dll"):
        with open(os.path.join(managed, dll), "wb") as f:
            f.write(z.read(DATA + "Managed/" + dll))
    r = subprocess.run(["dotnet", "build", "-c", "Release", "-o", "bin", "-p:Live2DDll=" + os.path.join(managed, "Live2DUnity.dll")],
                       cwd=build, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit("l2d_dump build failed:\n" + r.stdout[-3000:] + r.stderr[-2000:])
    shutil.copy2(os.path.join(managed, "UnityEngine.dll"), os.path.join(build, "bin"))
    return ["dotnet", app]


def expression_ops(e):
    """Cubism 2 expression -> parameter operations (as L2DExpressionMotion: add val-def, mult val/def, set val)."""
    ops = []
    for p in e.get("params", []):
        calc, v = p.get("calc", "add"), float(p.get("val", 0))
        if calc == "mult":
            d = float(p.get("def", 1)) or 1.0
            ops.append(["mult", p["id"], v / d])
        elif calc == "set":
            ops.append(["set", p["id"], v])
        else:
            ops.append(["add", p["id"], v - float(p.get("def", 0))])
    return ops


def export_live2d(z, out, work, dumper):
    import UnityPy
    models = []
    for member in sorted(n for n in z.namelist() if L2D_BUNDLE.match(n)):
        npc = L2D_BUNDLE.match(member).group(1)
        env = UnityPy.load(gb.unwrap(z.read(member)))
        ab = next(o for o in env.objects if o.type.name == "AssetBundle").read_typetree()
        byid = {o.path_id: o for o in env.objects}
        files = {}
        for c, info in ab["m_Container"]:
            o = byid.get(info["asset"]["m_PathID"])
            if o is not None and "/live2d/" in c:
                files[c.split("/live2d/", 1)[1].split("/", 1)[1].lower()] = o
        mj_key = next((k for k in files if k.endswith(".model.json")), None)
        if mj_key is None:
            log("  %s: no model.json" % npc)
            continue
        mj = lenient_json(gb.script_bytes(files[mj_key].read()))
        variants = mj.get("models", {})
        var = variants.get("1") or next(iter(variants.values()), None)
        if not var or (var["model"].lower() + ".bytes") not in files:
            log("  %s: model file not in the bundle" % npc)
            continue
        d = os.path.join(out, "l2d", npc)
        if os.path.isdir(d):
            shutil.rmtree(d)
        os.makedirs(os.path.join(d, "pose"))
        moc = os.path.join(work, npc + ".moc")
        os.makedirs(work, exist_ok=True)
        with open(moc, "wb") as f:
            f.write(gb.script_bytes(files[var["model"].lower() + ".bytes"].read()))
        ntex = 0
        for i, t in enumerate(var.get("textures", [])):
            o = files.get(t.lower())
            if o is None:
                break
            o.read().image.save(os.path.join(d, "tex%d.png" % i))
            ntex += 1
        base_ops = [["set", p["id"], float(p["value"])] for p in mj.get("default_params", [])]
        poses = [{"out": os.path.join(d, "pose", "_default.json"), "ops": base_ops}]
        exps = []
        for k in sorted(files):
            if k.startswith("expressions/") and k.endswith(".exp.json"):
                name = k[len("expressions/"):-len(".exp.json")]
                name = re.sub(r"^e[a-z0-9]+_", "", name)      # eaojiao_nu2, emichael_bishi -> nu2, bishi
                try:
                    e = lenient_json(gb.script_bytes(files[k].read()))
                except ValueError:
                    log("  %s: bad expression %s" % (npc, k))
                    continue
                poses.append({"out": os.path.join(d, "pose", name + ".json"), "ops": base_ops + expression_ops(e)})
                exps.append(name)
        with open(os.path.join(d, "info.json"), "w", encoding="utf-8") as f:
            json.dump({"npc": npc, "textures": ntex, "scale": mj.get("scale", 1), "talk_pos_y": mj.get("talk_pos_y"),
                       "expressions": exps}, f)
        models.append({"moc": moc, "base": os.path.join(d, "base.json"), "poses": poses})
    job = os.path.join(work, "job.json")
    with open(job, "w", encoding="utf-8") as f:
        json.dump({"models": models}, f)
    r = subprocess.run(list(dumper) + [job], capture_output=True, text=True)
    for line in (r.stdout + r.stderr).splitlines():
        log("  " + line)
    if r.returncode != 0:
        raise SystemExit("l2d_dump failed for some models")
    for m in models:                                  # the canvas goes into info.json too
        d = os.path.dirname(m["base"])
        with open(m["base"], encoding="utf-8") as f:
            canvas = json.load(f)["canvas"]
        with open(os.path.join(d, "info.json"), encoding="utf-8") as f:
            info = json.load(f)
        info["canvas"] = canvas
        with open(os.path.join(d, "info.json"), "w", encoding="utf-8") as f:
            json.dump(info, f)
    log("Live2D characters: %d, poses: %d" % (len(models), sum(len(m["poses"]) for m in models)))
    return len(models)


def load_data_file(z, member):
    """UnityPy environment of one serialized data file and its .resS / .resource companions."""
    import UnityPy
    env = UnityPy.Environment()
    env.load_file(z.read(member), name=os.path.basename(member))
    names = set(z.namelist())
    for extra in (member + ".resS", member + ".resource"):
        if extra in names:
            env.load_file(z.read(extra), name=os.path.basename(extra), is_dependency=True)
    return env


def pptr(v):
    """A component entry of m_Component in any of UnityPy's shapes -> {"m_FileID", "m_PathID"}."""
    if isinstance(v, dict):
        for k in ("component", "second"):
            if k in v:
                return v[k]
        return v
    return v[-1]


def read_resource(z, member, offset, size):
    """`size` bytes at `offset` of a .resource member, or None. The APK stores a few big ones in parts
    (<member>.split0, .split1, ...): the parts are joined, in order, to one file first."""
    names = set(z.namelist())
    if member in names:
        with z.open(member) as fh:
            fh.seek(offset)
            raw = fh.read(size)
    else:
        parts = []
        while "%s.split%d" % (member, len(parts)) in names:
            parts.append(z.read("%s.split%d" % (member, len(parts))))
        raw = b"".join(parts)[offset:offset + size]
    return raw if len(raw) == size else None


def sound_clip(z, member, path_id):
    """-> (clip name, FSB5 bytes) of the AudioClip that the prefab's AudioSource plays, or None.
    Prefab (GameObject) -> m_Component AudioSource (type 82) -> m_audioClip (often in another data file) ->
    m_Resource (source file, offset, size) = the FSB5 bytes."""
    env = load_data_file(z, member)
    f = list(env.files.values())[0]
    objs = {o.path_id: o for o in f.objects.values()}
    go = objs.get(path_id)
    if go is None or go.type.name != "GameObject":
        return None
    src = None
    for c in go.read_typetree().get("m_Component", []):
        p = pptr(c)
        o = objs.get(p.get("m_PathID")) if p.get("m_FileID", 0) == 0 else None
        if o is not None and o.type.name == "AudioSource":
            src = o.read_typetree()
            break
    if src is None:
        return None
    clip = src.get("m_audioClip") or {}
    fid, pid = clip.get("m_FileID", 0), clip.get("m_PathID", 0)
    if not pid:
        return None
    cf = f if fid == 0 else None
    if fid > 0:
        cf = list(load_data_file(z, DATA + f.externals[fid - 1].path).files.values())[0]
    o = {x.path_id: x for x in cf.objects.values()}.get(pid)
    if o is None or o.type.name != "AudioClip":
        return None
    t = o.read_typetree()
    r = t.get("m_Resource") or {}
    member2 = DATA + os.path.basename(str(r.get("m_Source", "")).replace("\\", "/"))
    if not r.get("m_Size"):
        return None
    raw = read_resource(z, member2, int(r.get("m_Offset", 0)), int(r["m_Size"]))
    if raw is None:
        return None
    return t.get("m_Name", ""), raw


def export_audio(z, out, res):
    """Music and event sounds a talk can name ("music Prefab/Music/<name>.prefab") -> <out>/audio/<folder>/<name>.fsb,
    the folder and name in lower case as in the Resources path (prefab/music/..., prefab/other/event/...)."""
    n = 0
    for path, (member, pid) in sorted(res.items()):
        rel = path[len(SOUND_PREFIX):] if path.startswith(SOUND_PREFIX) else ""
        if not rel.startswith(SOUND_DIRS):
            continue
        try:
            got = sound_clip(z, member, pid)
        except Exception as e:                           # one broken prefab must not stop the export
            log("  sound failed: %s (%s)" % (path, e))
            continue
        if got is None or got[1][:4] != b"FSB5":
            log("  no FSB5 clip: " + path)
            continue
        dest = os.path.join(out, "audio", *rel.split("/")) + ".fsb"
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest + ".tmp", "wb") as fh:
            fh.write(got[1])
        os.replace(dest + ".tmp", dest)
        n += 1
    log("music and event sounds: %d" % n)
    return n


def export(apk, out, work, parts=("bg", "audio", "l2d")):
    with zipfile.ZipFile(apk) as z:
        res = resource_map(z)
        log("resource map: %d paths" % len(res))
        if "bg" in parts:
            export_backgrounds(z, out, res)
        if "audio" in parts:
            export_audio(z, out, res)
        if "l2d" not in parts:
            return
        dumper = build_dumper(z, os.path.join(work, "l2d-dump-build"))
        export_live2d(z, out, os.path.join(work, "l2d-moc"), dumper)
