"""Tests of gcg1_art.read_resource on a made-up APK (no game files needed).

Run: python -I tools/gcg1/test_gcg1_art.py
"""
import io
import os
import sys
import unittest
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gcg1_art as ga  # noqa: E402

DATA = bytes(range(256)) * 4          # 1024 bytes


def apk(members):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, data in members.items():
            z.writestr(name, data)
    return zipfile.ZipFile(io.BytesIO(buf.getvalue()))


class ReadResource(unittest.TestCase):
    def test_whole_file(self):
        z = apk({"assets/bin/Data/a.resource": DATA})
        self.assertEqual(ga.read_resource(z, "assets/bin/Data/a.resource", 10, 100), DATA[10:110])

    def test_parts_joined_in_order(self):
        z = apk({"assets/bin/Data/a.resource.split0": DATA[:300], "assets/bin/Data/a.resource.split1": DATA[300:700],
                 "assets/bin/Data/a.resource.split2": DATA[700:]})
        self.assertEqual(ga.read_resource(z, "assets/bin/Data/a.resource", 0, 1024), DATA)
        self.assertEqual(ga.read_resource(z, "assets/bin/Data/a.resource", 250, 200), DATA[250:450])   # across a part edge

    def test_missing_or_too_short(self):
        z = apk({"assets/bin/Data/a.resource.split0": DATA[:300]})
        self.assertIsNone(ga.read_resource(z, "assets/bin/Data/b.resource", 0, 10))
        self.assertIsNone(ga.read_resource(z, "assets/bin/Data/a.resource", 0, 400))                # 300 bytes only


if __name__ == "__main__":
    unittest.main()
