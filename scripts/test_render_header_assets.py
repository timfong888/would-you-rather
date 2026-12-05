#!/usr/bin/env python3
"""Unit tests for header assets in store/ios/header/.

Checks that every placement:
  - has the exact Apple-spec dimensions
  - is RGB (no alpha channel — Apple rejects RGBA header assets)
  - contains both concept-E dominant colours (coral and teal speech bubbles)

Run from the repo root:
    python3 -m pytest scripts/test_render_header_assets.py
    python3 scripts/test_render_header_assets.py
"""
import sys
import unittest
from pathlib import Path
from PIL import Image

SPECS = {
    "header-21x9-3840x1646":    ((3840, 1646), (1646, 661, 1097, 493)),
    "search-3x2-3840x2560":     ((3840, 2560), (2168, 1030, 836, 765)),
    "universal-16x9-5244x2950": ((5244, 2950), (1402, 962, 1921, 660)),
}
DIR = Path("store/ios/header")

# Colour thresholds derived from E-two-bubbles-1024.png reference samples
_CORAL_RMIN, _CORAL_RB_MIN = 180, 60   # R > 180 AND R − B > 60
_TEAL_GMIN, _TEAL_BMIN, _TEAL_GR_MIN = 160, 150, 50  # G > 160 AND B > 150 AND G − R > 50


def _has_colour(img: Image.Image, test_fn, step: int = 20) -> bool:
    """Return True if any sampled pixel satisfies test_fn(r, g, b)."""
    px = img.load()
    W, H = img.size
    for y in range(0, H, step):
        for x in range(0, W, step):
            if test_fn(*px[x, y][:3]):
                return True
    return False


class HeaderAssetTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        if not DIR.exists():
            raise unittest.SkipTest(
                f"Output directory {DIR} not found — run scripts/render-header-assets.py first"
            )

    def _load(self, name: str) -> Image.Image:
        path = DIR / f"{name}.png"
        self.assertTrue(path.exists(), f"Missing asset: {path}")
        return Image.open(path)

    def _check(self, name: str, expected_size: tuple, _safe: tuple):
        img = self._load(name)

        self.assertEqual(
            img.size, expected_size,
            f"{name}: size {img.size} != Apple spec {expected_size}",
        )

        self.assertEqual(
            img.mode, "RGB",
            f"{name}: mode {img.mode!r} should be RGB — Apple rejects RGBA header assets",
        )

        self.assertTrue(
            _has_colour(img, lambda r, g, b: r > _CORAL_RMIN and r - b > _CORAL_RB_MIN),
            f"{name}: no coral pixels found — regenerate from concept E (E-two-bubbles-1024.png)",
        )

        self.assertTrue(
            _has_colour(img, lambda r, g, b: g > _TEAL_GMIN and b > _TEAL_BMIN and g - r > _TEAL_GR_MIN),
            f"{name}: no teal pixels found — regenerate from concept E (E-two-bubbles-1024.png)",
        )

    def test_header_21x9(self):
        self._check("header-21x9-3840x1646", (3840, 1646), (1646, 661, 1097, 493))

    def test_search_3x2(self):
        self._check("search-3x2-3840x2560", (3840, 2560), (2168, 1030, 836, 765))

    def test_universal_16x9(self):
        self._check("universal-16x9-5244x2950", (5244, 2950), (1402, 962, 1921, 660))


if __name__ == "__main__":
    result = unittest.main(verbosity=2, exit=False)
    sys.exit(0 if result.result.wasSuccessful() else 1)
