"""The catalog's tables come from the player's game data folder (and the release APK for the card table).

    GCG_DATA=<game data folder> [GCG_APK=<release apk>] python -m unittest tools/l2d-viewer/test_game_data.py

Skipped without GCG_DATA; the card-table test also needs GCG_APK and release/client next to the tool.
"""
import json
import os
import sys
import tempfile
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import catalog  # noqa: E402
import game_data  # noqa: E402

DATA = os.environ.get("GCG_DATA", "")
APK = os.environ.get("GCG_APK", "")
HAS_DATA = bool(DATA) and os.path.isfile(os.path.join(DATA, "setting.u")) and os.path.isfile(os.path.join(DATA, "lang.u"))


class Swap(unittest.TestCase):
    def test_bundle_encrypt_is_its_own_inverse(self):
        data = bytes(range(256)) * 64
        self.assertEqual(game_data.swap(game_data.swap(data)), data)
        self.assertNotEqual(game_data.swap(data), data)


@unittest.skipUnless(HAS_DATA, "GCG_DATA (game data folder with setting.u and lang.u) not set")
class FromDataFolder(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.notes = []
        cls.out = game_data.materialize(DATA, os.path.join(cls.tmp.name, "tables"), log=cls.notes.append)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_text_tables_and_lang(self):
        for rel in game_data.TEXT_TABLES:
            p = os.path.join(self.out, *rel.split("/"))
            self.assertTrue(os.path.isfile(p), rel)
        with open(os.path.join(self.out, "lang.json"), encoding="utf-8") as f:
            lang = json.load(f)
        self.assertGreater(len(lang), 10000)
        self.assertTrue(lang.get("_GirlInfo.4.GirlName"))
        rows = catalog.read_table(catalog.find_ci(self.out, "live2d/action.txt"), must="action")
        self.assertGreater(len(rows), 100)

    def test_without_apk_no_card_table_and_a_note(self):
        self.assertFalse(os.path.exists(os.path.join(self.out, "item", "charactercard.txt")))
        self.assertTrue(any("apk" in n.lower() for n in self.notes), self.notes)
        nm = catalog.names(self.out)
        self.assertTrue(nm.get("girl04", {}).get("name"))                 # girl names still come from lang.u

    def test_second_run_skips_the_work(self):
        stamp = os.path.join(self.out, "stamp.json")
        before = os.path.getmtime(stamp)
        time.sleep(0.05)
        game_data.materialize(DATA, self.out)
        self.assertEqual(os.path.getmtime(stamp), before)


CLIENT = os.path.join(game_data.REPO, "release", "client", "asset_tools.py")


@unittest.skipUnless(HAS_DATA and APK and os.path.isfile(APK) and os.path.isfile(CLIENT),
                     "GCG_DATA, GCG_APK or release/client missing")
class CardTable(unittest.TestCase):
    def test_card_names_with_the_apk(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = game_data.materialize(DATA, os.path.join(tmp, "tables"), APK)
            rows = catalog.read_table(os.path.join(out, "item", "charactercard.txt"), must="ModelId")
            self.assertGreater(len(rows), 200)
            self.assertTrue({"Genre", "Detail", "ModelId", "DescriptionIndex", "ClothName"} <= set(rows[0]))
            nm = catalog.names(out)
            cards = [v for v in nm.values() if v.get("kind") == "Card"]
            self.assertGreater(len(cards), 150)


if __name__ == "__main__":
    unittest.main()
