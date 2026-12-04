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


if __name__ == "__main__":
    unittest.main()
