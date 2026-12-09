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


class ClientDir(unittest.TestCase):
    """Where the card reader (release/client/asset_tools.py) is looked for."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.saved = (game_data.REPO, os.environ.pop("GCG_CLIENT_DIR", None))
        self.addCleanup(self.restore)

    def restore(self):
        game_data.REPO = self.saved[0]
        os.environ.pop("GCG_CLIENT_DIR", None)
        if self.saved[1] is not None:
            os.environ["GCG_CLIENT_DIR"] = self.saved[1]

    def make(self, *parts):
        d = os.path.join(self.tmp.name, *parts)
        os.makedirs(d)
        open(os.path.join(d, "asset_tools.py"), "w").close()
        return os.path.abspath(d)

    def test_none_when_nothing_holds_the_reader(self):
        game_data.REPO = self.tmp.name
        self.assertIsNone(game_data.client_dir())

    def test_own_repository_first(self):
        game_data.REPO = self.tmp.name
        own = self.make("release", "client")
        self.make("repos", "GirlCafeGun-Remake", "release", "client")
        self.assertEqual(game_data.client_dir(), own)

    def test_a_copy_in_the_offline_repository_finds_the_remake_clone(self):
        game_data.REPO = self.tmp.name
        self.make("repos", "GirlCafeGun-Remake-wt-phone", "release", "client")
        main = self.make("repos", "GirlCafeGun-Remake", "release", "client")
        self.assertEqual(game_data.client_dir(), main)       # the main clone sorts before its worktrees

    def test_environment_wins(self):
        game_data.REPO = self.tmp.name
        self.make("release", "client")
        elsewhere = self.make("elsewhere")
        os.environ["GCG_CLIENT_DIR"] = elsewhere
        self.assertEqual(game_data.client_dir(), elsewhere)

    def test_card_rows_say_what_is_missing(self):
        game_data.REPO = self.tmp.name
        with self.assertRaises(FileNotFoundError) as ctx:
            game_data.card_rows(b"", "x.apk")
        self.assertIn("GCG_CLIENT_DIR", str(ctx.exception))

    def test_a_table_made_without_the_reader_is_made_again_with_it(self):
        game_data.REPO = self.tmp.name
        self.assertIsNone(game_data.client_dir())
        data = os.path.join(self.tmp.name, "data")
        os.makedirs(data)
        out = os.path.join(self.tmp.name, "tables")
        game_data.materialize(data, out)
        stamp = os.path.join(out, "stamp.json")
        with open(stamp, encoding="utf-8") as f:
            before = f.read()
        self.make("release", "client")
        game_data.materialize(data, out)
        with open(stamp, encoding="utf-8") as f:
            self.assertNotEqual(f.read(), before)


class OutfitName(unittest.TestCase):
    def test_the_girl_is_left_off(self):
        self.assertEqual(catalog.outfit_name("Casual - Cornelia", "Cornelia"), "Casual")
        self.assertEqual(catalog.outfit_name("Moon-viewing·Cornelia", "Cornelia"), "Moon-viewing")
        self.assertEqual(catalog.outfit_name("Fairytale - Shi Wuxia", "Shi Wuxia"), "Fairytale")

    def test_the_short_name_of_a_full_name(self):
        self.assertEqual(catalog.outfit_name("Casual - Juno", "Juno Emmons"), "Casual")
        self.assertEqual(catalog.outfit_name("Otherland Travelogue·Yuki", "Kikuri Yuki"), "Otherland Travelogue")
        self.assertEqual(catalog.outfit_name("Casual - Gigi", "Giselle Marsh", "Gigi"), "Casual")     # the nick name

    def test_another_girl_or_none_keeps_the_title(self):
        self.assertEqual(catalog.outfit_name("Official Dress - Rococo", "Cornelia"), "Official Dress - Rococo")
        self.assertEqual(catalog.outfit_name("Casual - Cornelia", ""), "Casual - Cornelia")
        self.assertEqual(catalog.outfit_name("Cornelia", "Cornelia"), "Cornelia")      # no outfit part left


CLIENT = game_data.client_dir()


@unittest.skipUnless(HAS_DATA and APK and os.path.isfile(APK) and CLIENT,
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
            # the in-game Fashion tab of Cornelia (girl 2): Training Suit = l2d02, Maid = l2d04 (textures checked)
            self.assertEqual(nm["girl02/l2d02"]["outfit"], "Training Suit")
            self.assertEqual(nm["girl02/l2d04"]["outfit"], "Maid")
            listed = {m["key"]: m["name"] for m in catalog.build(DATA, os.path.join(tmp, "cache"), out)["models"]}
            self.assertEqual([listed["girl02/l2d%02d" % i] for i in (1, 2, 3, 4)],
                             ["Casual", "Training Suit", "Cheerleader", "Maid"])


if __name__ == "__main__":
    unittest.main()
