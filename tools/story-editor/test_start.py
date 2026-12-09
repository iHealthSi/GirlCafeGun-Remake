"""Tests of start.py's vgmstream download (no network: the download is a stand-in).

Run: python -I tools/story-editor/test_start.py
"""
import builtins
import hashlib
import io
import os
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import start  # noqa: E402


def zip_of(files):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        for name, data in files.items():
            z.writestr(name, data)
    return b.getvalue()


class Response(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class Download(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = Path(self.tmp.name)
        self.saved = (start.WORK, start.CONFIG, start.VGM_DIR, dict(start.VGM_ZIPS), start.urllib.request.urlopen,
                      builtins.input, start.vgm_platform, start.shutil.which)
        start.WORK, start.CONFIG, start.VGM_DIR = d, d / "config.json", d / "vendor" / "vgmstream"
        start.vgm_platform = lambda: "linux"
        start.shutil.which = lambda name: None
        builtins.input = lambda prompt="": "y"
        self.urls = []

    def tearDown(self):
        (start.WORK, start.CONFIG, start.VGM_DIR, zips, start.urllib.request.urlopen, builtins.input,
         start.vgm_platform, start.shutil.which) = self.saved
        start.VGM_ZIPS.clear()
        start.VGM_ZIPS.update(zips)
        self.tmp.cleanup()

    def serve(self, raw):
        def urlopen(url, timeout=None):
            self.urls.append(url)
            return Response(raw)
        start.urllib.request.urlopen = urlopen

    def test_pinned_url(self):
        self.serve(b"x")
        start.offer_vgmstream({})
        self.assertEqual(self.urls, ["https://github.com/vgmstream/vgmstream/releases/download/r2168/vgmstream-linux.zip"])

    def test_wrong_hash_writes_nothing(self):
        self.serve(zip_of({"vgmstream-cli": b"bin"}))
        start.offer_vgmstream({})
        self.assertFalse(start.VGM_DIR.exists())

    def test_right_hash_unpacks(self):
        raw = zip_of({"vgmstream-cli": b"bin", "COPYING": b"isc"})
        start.VGM_ZIPS["linux"] = ("vgmstream-linux.zip", hashlib.sha256(raw).hexdigest())
        self.serve(raw)
        start.offer_vgmstream({})
        self.assertEqual((start.VGM_DIR / "vgmstream-cli").read_bytes(), b"bin")
        self.assertTrue(start.vgm_installed())

    def test_zip_slip_refused(self):
        with self.assertRaises(ValueError):
            start.unzip_into(zip_of({"../evil.txt": b"x"}), start.VGM_DIR)
        self.assertFalse((start.WORK / "vendor" / "evil.txt").exists())

    def test_no_and_remembered(self):
        builtins.input = lambda prompt="": "n"
        self.serve(b"x")
        cfg = {}
        start.offer_vgmstream(cfg)
        self.assertEqual(cfg, {"vgmstream": "no"})
        start.offer_vgmstream(cfg)
        self.assertEqual(self.urls, [])

    def test_installed_not_asked(self):
        start.VGM_DIR.mkdir(parents=True)
        (start.VGM_DIR / "vgmstream-cli.exe").write_bytes(b"")
        builtins.input = lambda prompt="": self.fail("asked")
        start.offer_vgmstream({})


class Live2dCore(Download):
    """The Cubism Core runs in the editor page: only a file with a known sha256 is written."""
    def setUp(self):
        super().setUp()
        self.saved_core = (start.CORE, set(start.CORE_SHA256))
        start.CORE = start.WORK / "vendor" / "live2dcubismcore.min.js"

    def tearDown(self):
        start.CORE, sha = self.saved_core
        start.CORE_SHA256.clear()
        start.CORE_SHA256.update(sha)
        super().tearDown()

    def test_unknown_core_writes_nothing(self):
        self.serve(b"/* not the core */")
        start.offer_live2d({})
        self.assertEqual(self.urls, [start.CORE_URL])
        self.assertFalse(start.CORE.exists())

    def test_known_core_saved(self):
        raw = b"/* Live2D Cubism Core */"
        start.CORE_SHA256.add(hashlib.sha256(raw).hexdigest())
        self.serve(raw)
        start.offer_live2d({})
        self.assertEqual(start.CORE.read_bytes(), raw)


class PagePort(unittest.TestCase):
    def test_port_from_args(self):
        self.assertEqual(start.page_port(["--port", "4311"]), "4311")
        self.assertEqual(start.page_port(["--rebuild", "--port=4400"]), "4400")

    def test_default_port(self):
        old = os.environ.pop("PORT", None)
        try:
            self.assertEqual(start.page_port(["--open"]), "4310")
        finally:
            if old is not None:
                os.environ["PORT"] = old


class Gcg1(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = Path(self.tmp.name)
        self.saved = (start.WORK, start.CONFIG, builtins.input)
        start.WORK, start.CONFIG = d / "work", d / "work" / "config.json"
        self.apk = d / "game.apk"
        with zipfile.ZipFile(self.apk, "w") as z:
            z.writestr("AndroidManifest.xml", b"")

    def tearDown(self):
        start.WORK, start.CONFIG, builtins.input = self.saved
        self.tmp.cleanup()

    def test_apk_passed_on(self):
        builtins.input = lambda prompt="": '"%s"' % self.apk
        self.assertEqual(start.offer_gcg1({}, ["--open"]), ["--open", "--gcg1-apk", str(self.apk.resolve())])

    def test_skip_remembered(self):
        builtins.input = lambda prompt="": ""
        cfg = {}
        self.assertEqual(start.offer_gcg1(cfg, []), [])
        self.assertEqual(cfg, {"gcg1": "no"})
        builtins.input = lambda prompt="": self.fail("asked")
        start.offer_gcg1(cfg, [])

    def test_not_an_apk(self):
        builtins.input = lambda prompt="": str(start.HERE / "start.py")
        self.assertEqual(start.offer_gcg1({}, []), [])

    def test_flag_or_known_apk_not_asked(self):
        builtins.input = lambda prompt="": self.fail("asked")
        self.assertEqual(start.offer_gcg1({}, ["--gcg1-apk", "x"]), ["--gcg1-apk", "x"])
        (start.WORK / "gcg1").mkdir(parents=True)
        (start.WORK / "gcg1" / "source.json").write_text("{}")
        self.assertEqual(start.offer_gcg1({}, []), [])


if __name__ == "__main__":
    unittest.main()
