"""Tests of gcg1_ui_art.redraw on synthetic sprites (no APK needed). Run: python -I test_gcg1_ui_art.py"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

import gcg1_ui_art as ua  # noqa: E402


def icon_with_caption():
    """60x60: a blue square icon on top, a white block with a dark outline (the old caption) at the bottom."""
    im = Image.new("RGBA", (60, 60), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle((15, 2, 45, 30), fill=(60, 120, 220, 255))
    d.rectangle((8, 40, 52, 56), fill=(40, 30, 20, 255))
    d.rectangle((11, 43, 49, 53), fill=(255, 255, 255, 255))
    return im


needs_font = unittest.skipUnless(os.path.isfile(ua.FONT) or ua._fallback(),
                                 "no font %s: set GCG_FONT_PATH to a .ttf" % ua.FONT)


class Redraw(unittest.TestCase):
    @needs_font
    def test_glyphs_box_only(self):
        im = icon_with_caption()
        out = ua.redraw(im, "Ab", {"box": (0, 36, 60, 60)})
        a, b = np.array(im), np.array(out)
        self.assertTrue((a[:36] == b[:36]).all(), "pixels above the box changed")
        self.assertFalse((a[36:] == b[36:]).all(), "nothing drawn")

    @needs_font
    def test_all_clears_words(self):
        im = Image.new("RGBA", (80, 30), (0, 0, 0, 0))
        ImageDraw.Draw(im).rectangle((5, 5, 75, 25), fill=(250, 200, 40, 255))
        out = ua.redraw(im, "Go", {"clear": "all", "stroke": None})
        a = np.array(out)
        self.assertGreater((a[..., 3] == 0).sum(), (np.array(im)[..., 3] == 0).sum(), "old words not cleared")
        self.assertGreater((a[..., 3] > 200).sum(), 30, "new word not drawn")

    @needs_font
    def test_bottom_and_tab_boxes(self):
        im = icon_with_caption()
        out = ua.redraw(im, "Ab", {"bottom": 0.4})
        self.assertTrue((np.array(im)[:30] == np.array(out)[:30]).all())
        tab = Image.new("RGBA", (120, 40), (0, 0, 0, 0))
        ImageDraw.Draw(tab).rectangle((2, 2, 36, 36), fill=(200, 60, 60, 255))
        ImageDraw.Draw(tab).rectangle((50, 8, 110, 30), fill=(230, 230, 255, 255))
        out = ua.redraw(tab, "Gifts", dict(ua.TAB))
        self.assertTrue((np.array(tab)[:, :36] == np.array(out)[:, :36]).all(), "the tab icon changed")

    def test_labels_unique(self):
        names = [(w, n) for w, n, _, _ in ua.LABELS]
        self.assertEqual(len(names), len(set(names)))


class Fallback(unittest.TestCase):
    """Without Bahnschrift the labels use the bundled Barlow, one file per width."""
    def test_bundled_barlow_draws(self):
        old = ua.FONT
        ua.FONT = ua.BAHNSCHRIFT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "no-such-font.ttf")
        try:
            self.assertTrue(ua._fallback())
            for style in ua.STYLES:
                self.assertIn("Barlow", ua._font(40, style).getname()[0])
            out = ua.redraw(icon_with_caption(), "Ab", {"box": (0, 36, 60, 60)})
            self.assertFalse((np.array(out)[36:] == np.array(icon_with_caption())[36:]).all(), "nothing drawn")
        finally:
            ua.FONT = ua.BAHNSCHRIFT = old

    def test_asked_font_missing_is_an_error(self):
        old = ua.FONT
        ua.FONT = "no-such-font.ttf"
        try:
            self.assertFalse(ua._fallback())
            with self.assertRaises(FileNotFoundError):
                ua._font(40, "Bold")
        finally:
            ua.FONT = old


if __name__ == "__main__":
    unittest.main()
