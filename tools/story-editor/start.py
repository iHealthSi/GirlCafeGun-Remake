#!/usr/bin/env python3
"""One-step launcher for the story editor.

Run it (or double-click start.cmd). It does everything the first time:
  1. makes a private Python environment in work/venv,
  2. installs the packages from requirements.txt if they are missing,
  3. asks for the game data folder once and remembers it (work/config.json),
  4. offers to download the Live2D runtime once (needed only to draw characters),
  5. offers to download vgmstream once (needed only to play the game's music and sounds),
  6. asks once for your copy of the 2017 client's APK (GCG-1; optional: without it the editor hides GCG-1),
  7. starts the editor and opens the page.
Next runs skip every step that is already done. Extra options go to story_editor.py
(for example: --official <lang.u> --rebuild --port 4311). Nothing outside work/ is written.
"""
import hashlib
import io
import json
import os
import platform
import shutil
import stat
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK = HERE / "work"
VENV = WORK / "venv"
CONFIG = WORK / "config.json"
CORE = WORK / "vendor" / "live2dcubismcore.min.js"
CORE_URL = "https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js"
# sha256 of the Cubism Core files we checked (the page runs it): a changed file at that address is not written
CORE_SHA256 = {"25ae938cb4fe282ce189b357bcc97e603d1e1f7ec78bf04150d401c23cdc792f"}   # Cubism Core 2026-12-09
MARKER_FILES = ("setting.u", "lang.u")
VGM_DIR = WORK / "vendor" / "vgmstream"
VGM_RELEASE = "r2168"           # pinned: a later release is new code (sha256 of each zip from the release page)
VGM_ZIPS = {
    "win64": ("vgmstream-win64.zip", "692d45070852a35c1fa42726aa3c9de528e44eec925d37d99b1074256b99a229"),
    "linux": ("vgmstream-linux.zip", "2dfdfddda68e0e36e62f20dc050a4e45f4bc3318c7efeadf8a063df646d57c84"),
    "mac": ("vgmstream-mac.zip", "91fb9da354211acf41c3ea5626c003df1562900be90cb84ad3db278165b43dcb"),
}


def say(text):
    print("[story-editor] " + text, flush=True)


def venv_python():
    return VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def run(cmd, **kw):
    return subprocess.run([str(c) for c in cmd], **kw)


def ensure_venv():
    py = venv_python()
    if py.exists() and run([py, "-c", "import sys"], capture_output=True).returncode == 0:
        return py
    say("Creating the Python environment (first run only) ...")
    if VENV.exists():
        import shutil
        shutil.rmtree(VENV, ignore_errors=True)
    WORK.mkdir(exist_ok=True)
    r = run([sys.executable, "-m", "venv", VENV])
    if r.returncode != 0 or not py.exists():
        sys.exit("Could not create the environment. On Linux install the 'python3-venv' package, then run again.")
    return py


def ensure_packages(py):
    ok = run([py, "-c", "import UnityPy"], capture_output=True).returncode == 0
    if ok:
        return
    say("Installing the required packages (UnityPy) ...")
    r = run([py, "-m", "pip", "install", "--disable-pip-version-check", "-r", HERE / "requirements.txt"])
    if r.returncode != 0:
        sys.exit("Package install failed (see the messages above). Check the internet connection and run again.")
    if run([py, "-c", "import UnityPy"], capture_output=True).returncode != 0:
        sys.exit("UnityPy still cannot be imported after the install.")


def load_config():
    try:
        return json.loads(CONFIG.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def save_config(cfg):
    WORK.mkdir(exist_ok=True)
    CONFIG.write_text(json.dumps(cfg, indent=2), encoding="utf-8")


def looks_like_data(folder):
    return folder.is_dir() and all((folder / f).exists() for f in MARKER_FILES)


def ask_data_folder(cfg):
    say("Which folder holds the game data (it contains setting.u and lang.u)?")
    say("This is the app's 'files' folder, or where you unpacked the data packs.")
    while True:
        try:
            text = input("Game data folder: ").strip().strip('"')
        except EOFError:
            sys.exit("No game data folder given. Start again with: --data <folder>")
        folder = Path(text).expanduser()
        if looks_like_data(folder):
            cfg["data"] = str(folder.resolve())
            save_config(cfg)
            return cfg["data"]
        say("That folder has no setting.u and lang.u. Try again (Ctrl+C to quit).")


def offer_live2d(cfg):
    if CORE.exists() or cfg.get("live2d") == "no":
        return
    say("Characters need the Live2D Cubism Core, which Live2D publishes under its own licence")
    say("(https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html).")
    try:
        answer = input("Download it now into work/vendor? [y/N]: ").strip().lower()
    except EOFError:
        answer = ""
    if answer != "y":
        cfg["live2d"] = "no"
        save_config(cfg)
        say("Skipped. The editor works; the characters checkbox does nothing. Delete work/config.json to be asked again.")
        return
    try:
        CORE.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(CORE_URL, timeout=60) as resp:
            raw = resp.read(16 * 1024 * 1024)
        got = hashlib.sha256(raw).hexdigest()
        if got not in CORE_SHA256:
            say("Download refused: its sha256 is %s, not a Cubism Core this editor knows. Nothing was written. "
                "If Live2D released a new Core, check it and put the file there by hand: %s" % (got, CORE))
            return
        CORE.write_bytes(raw)
        say("Live2D runtime saved.")
    except Exception as exc:  # network errors vary
        say("Download failed (%s). Put the file there by hand: %s" % (exc, CORE))


def vgm_platform():
    if os.name == "nt":
        return "win64" if platform.machine().endswith("64") else None
    return {"linux": "linux", "darwin": "mac"}.get(sys.platform)


def vgm_installed():
    return any((VGM_DIR / n).is_file() for n in ("vgmstream-cli.exe", "vgmstream-cli")) or shutil.which("vgmstream-cli")


def unzip_into(raw, folder):
    """Extracts a zip into folder; refuses a member that would land outside it."""
    folder = folder.resolve()
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        for info in z.infolist():
            target = (folder / info.filename).resolve()
            if target != folder and folder not in target.parents:
                raise ValueError("unsafe path in the zip: %s" % info.filename)
        folder.mkdir(parents=True, exist_ok=True)
        z.extractall(folder)
    for n in ("vgmstream-cli",):
        f = folder / n
        if f.is_file():
            f.chmod(f.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)


def offer_vgmstream(cfg):
    if vgm_installed() or cfg.get("vgmstream") == "no":
        return
    plat = vgm_platform()
    if not plat:
        say("Music and sounds need vgmstream-cli; there is no ready build for this system. Install it, then start")
        say("the editor with --vgmstream <vgmstream-cli>.")
        return
    name, digest = VGM_ZIPS[plat]
    url = "https://github.com/vgmstream/vgmstream/releases/download/%s/%s" % (VGM_RELEASE, name)
    say("The game's music and sounds play after vgmstream decodes them (open source, ISC licence, about 5 MB):")
    say(url)
    try:
        answer = input("Download it now into work/vendor/vgmstream? [y/N]: ").strip().lower()
    except EOFError:
        answer = ""
    if answer != "y":
        cfg["vgmstream"] = "no"
        save_config(cfg)
        say("Skipped. The editor works without sound. Delete work/config.json to be asked again.")
        return
    try:
        with urllib.request.urlopen(url, timeout=120) as resp:
            raw = resp.read()
        got = hashlib.sha256(raw).hexdigest()
        if got != digest:
            say("Download refused: its sha256 is %s, the release says %s. Nothing was written." % (got, digest))
            return
        unzip_into(raw, VGM_DIR)
        say("vgmstream saved.")
    except Exception as exc:  # network and zip errors vary
        say("Download failed (%s). Unpack %s into %s by hand." % (exc, url, VGM_DIR))
        return
    if not shutil.which("ffmpeg"):
        say("No ffmpeg on PATH: the editor keeps the sounds as WAV files (larger cache). With ffmpeg it keeps Ogg.")


def offer_gcg1(cfg, args):
    """GCG-1 (the 2017 client) is optional: asks once for the user's own APK; the editor remembers it."""
    if any(a in ("--gcg1-apk", "--gcg1") or a.startswith(("--gcg1-apk=", "--gcg1=")) for a in args):
        return args
    if cfg.get("gcg1") == "no" or (WORK / "gcg1" / "source.json").exists() \
            or not (HERE.parent / "gcg1" / "gcg1.py").is_file():
        return args
    say("Optional: the tab GCG-1 shows the 2017 client (CN 1.12.1) with our English, its pictures, music and")
    say("characters. It needs your own copy of that APK; the editor unpacks it into work/gcg1.")
    try:
        text = input("GCG-1 APK (Enter to skip): ").strip().strip('"')
    except EOFError:
        text = ""
    if not text:
        cfg["gcg1"] = "no"
        save_config(cfg)
        say("Skipped. Start with --gcg1-apk <file> later, or delete work/config.json to be asked again.")
        return args
    f = Path(text).expanduser()
    if not f.is_file() or not zipfile.is_zipfile(f):
        say("Not an APK: %s. Skipped this time." % f)
        return args
    return args + ["--gcg1-apk", str(f.resolve())]


def main():
    if sys.version_info < (3, 10):
        sys.exit("Python 3.10 or newer is needed. This is %s." % sys.version.split()[0])
    args = sys.argv[1:]
    py = ensure_venv()
    ensure_packages(py)
    cfg = load_config()

    needs_data = not any(a == "--data" or a.startswith("--data=") for a in args) and not os.environ.get("GCG_DATA")
    if needs_data:
        data = cfg.get("data")
        if not data or not looks_like_data(Path(data)):
            data = ask_data_folder(cfg)
        args = ["--data", data] + args
    if "--open" not in args and "--export" not in args and "--no-open" not in args:
        args.append("--open")
    args = [a for a in args if a != "--no-open"]
    offer_live2d(cfg)
    if "--vgmstream" not in args:
        offer_vgmstream(cfg)
    if "--export" not in args:
        args = offer_gcg1(cfg, args)

    say("Starting. Page: http://127.0.0.1:%s (Ctrl+C stops it)." % page_port(args))
    env = dict(os.environ, PYTHONUTF8="1")
    try:
        rc = run([py, "-X", "utf8", HERE / "story_editor.py"] + args, env=env).returncode
    except KeyboardInterrupt:
        rc = 0
    sys.exit(rc)


def page_port(args):
    """The port story_editor.py will use: --port N or --port=N, else $PORT, else 4310."""
    port = os.environ.get("PORT") or "4310"
    for i, a in enumerate(args):
        if a == "--port" and i + 1 < len(args):
            port = args[i + 1]
        elif a.startswith("--port="):
            port = a.split("=", 1)[1]
    return port


if __name__ == "__main__":
    main()
