#!/usr/bin/env python3
"""Fail if any bright art (mark or text) leaves the safe area, or an asset has alpha or the wrong size."""
import sys
from PIL import Image
import numpy as np
SPECS = {"header-21x9-3840x1646": ((3840, 1646), (1646, 661, 1097, 493)),
         "search-3x2-3840x2560": ((3840, 2560), (2168, 1030, 836, 765)),
         "universal-16x9-5244x2950": ((5244, 2950), (1402, 962, 1921, 660))}
bad = 0
for name, (size, (sw, sh, sx, sy)) in SPECS.items():
    im = Image.open(f"{sys.argv[1] if len(sys.argv) > 1 else 'store/ios/header'}/{name}.png")
    if im.size != size or im.mode != "RGB": print("FAIL size/mode", name, im.size, im.mode); bad += 1; continue
    a = np.asarray(im); m = (a.min(axis=2) > 150) | ((a[..., 0] > 200) & (a[..., 1] < 140)) | ((a[..., 1] > 180) & (a[..., 0] < 120))
    ys, xs = np.where(m); x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    ok = x0 >= sx and x1 <= sx + sw and y0 >= sy and y1 <= sy + sh
    print("ok  " if ok else "FAIL", name, f"art ({x0},{y0})-({x1},{y1}) safe ({sx},{sy})-({sx+sw},{sy+sh})"); bad += not ok
sys.exit(1 if bad else 0)
