#!/usr/bin/env python3
"""Fail if any bright art (mark or text) leaves the safe area, or an asset has alpha or the wrong size.
Needs only Pillow (Python 3.11 or newer): python3 -m pip install -r scripts/requirements-header-assets.txt
Usage: python3 scripts/check-header-assets.py   # checks store/ios/header/"""
import sys
from pathlib import Path
from PIL import Image, ImageChops
SPECS = {"header-21x9-3840x1646": ((3840, 1646), (1646, 661, 1097, 493)),
         "search-3x2-3840x2560": ((3840, 2560), (2168, 1030, 836, 765)),
         "universal-16x9-5244x2950": ((5244, 2950), (1402, 962, 1921, 660))}
D = Path("store/ios/header")

def on(channel, test):
    return channel.point(lambda v: 255 if test(v) else 0)

def art_mask(im):
    r, g, b = im.split()
    white = on(ImageChops.darker(ImageChops.darker(r, g), b), lambda v: v > 150)
    coral = ImageChops.darker(on(r, lambda v: v > 200), on(g, lambda v: v < 140))
    teal = ImageChops.darker(on(g, lambda v: v > 180), on(r, lambda v: v < 120))
    return ImageChops.lighter(ImageChops.lighter(white, coral), teal)

bad = 0
for name, (size, (sw, sh, sx, sy)) in SPECS.items():
    path = D / f"{name}.png"
    if not path.exists(): print("FAIL missing", path); bad += 1; continue
    im = Image.open(path)
    if im.size != size or im.mode != "RGB": print("FAIL size/mode", name, im.size, im.mode); bad += 1; continue
    box = art_mask(im).getbbox()
    if box is None: print("FAIL no art found", name); bad += 1; continue
    x0, y0, x1, y1 = box[0], box[1], box[2] - 1, box[3] - 1
    ok = x0 >= sx and x1 <= sx + sw and y0 >= sy and y1 <= sy + sh
    print("ok  " if ok else "FAIL", name, f"art ({x0},{y0})-({x1},{y1}) safe ({sx},{sy})-({sx+sw},{sy+sh})"); bad += not ok
sys.exit(1 if bad else 0)
