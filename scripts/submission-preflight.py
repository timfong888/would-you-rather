#!/usr/bin/env python3
"""iOS App Store submission asset preflight check.
Validates screenshots and product page header artwork before upload.
Needs Pillow: python3 -m pip install -r scripts/requirements-header-assets.txt
Usage: python3 scripts/submission-preflight.py [--headers-only]
  --headers-only  Skip screenshot validation (use until real screenshots are committed).
Exit 0 = all checks pass. Exit 1 = one or more failures.
"""
import sys
from pathlib import Path
from PIL import Image, ImageChops

HEADERS_ONLY = "--headers-only" in sys.argv

SCREENSHOTS = {
    "iphone-6.9": {
        "dir": Path("store/ios/screenshots/iphone-6.9"),
        "size": (1320, 2868),
        "required": 6,
        "label": "iPhone 6.9\" (1320×2868)",
    },
}

HEADERS = {
    "header-21x9-3840x1646": {
        "file": Path("store/ios/header/header-21x9-3840x1646.png"),
        "size": (3840, 1646),
        "label": "Header 21:9  (Header placement, iOS 27+)",
        "safe": (1646, 661, 1097, 493),
    },
    "search-3x2-3840x2560": {
        "file": Path("store/ios/header/search-3x2-3840x2560.png"),
        "size": (3840, 2560),
        "label": "Search 3:2   (Search Results placement)",
        "safe": (2168, 1030, 836, 765),
    },
    "universal-16x9-5244x2950": {
        "file": Path("store/ios/header/universal-16x9-5244x2950.png"),
        "size": (5244, 2950),
        "label": "Universal 16:9 (Header + Search Results — recommended upload)",
        "safe": (1402, 962, 1921, 660),
    },
}

PASS = "[ OK ]"
FAIL = "[FAIL]"
WARN = "[WARN]"

failures = 0

def report(status, label, detail=""):
    global failures
    if status == FAIL:
        failures += 1
    suffix = f"  {detail}" if detail else ""
    print(f"{status} {label}{suffix}")


print("=" * 70)
print("iOS SUBMISSION PREFLIGHT — Would You Rather")
print("=" * 70)

# --- Screenshots ---
print()
print("SCREENSHOTS")
print("-" * 40)
if HEADERS_ONLY:
    print(f"{WARN}  Screenshot check skipped (--headers-only).  Remove flag once real screenshots are committed.")
else:
    for key, spec in SCREENSHOTS.items():
        d = spec["dir"]
        if not d.exists():
            report(FAIL, spec["label"], f"directory not found: {d}")
            continue
        pngs = sorted(d.glob("*.png"))
        if len(pngs) < spec["required"]:
            report(FAIL, spec["label"], f"{len(pngs)}/{spec['required']} PNG files found")
            continue
        bad = []
        for p in pngs:  # validate every PNG, not just the first N
            try:
                im = Image.open(p)
                im.load()  # fully decode to catch truncated files
                if im.size != spec["size"]:
                    bad.append(f"{p.name}: {im.size} ≠ {spec['size']}")
                if "A" in im.getbands():
                    bad.append(f"{p.name}: has alpha channel")
                # Detect solid-colour placeholder (all pixels identical)
                extrema = im.getextrema()
                if all(mn == mx for mn, mx in extrema):
                    bad.append(f"{p.name}: solid-colour placeholder — replace with a real screenshot before upload")
            except Exception as e:
                bad.append(f"{p.name}: {e}")
        if len(pngs) > 10:
            bad.append(f"{len(pngs)} files — Apple caps a set at 10 screenshots")
        if bad:
            for msg in bad:
                report(FAIL, spec["label"], msg)
        else:
            names = ", ".join(p.name for p in pngs[:spec["required"]])
            report(PASS, spec["label"], f"{len(pngs)} files  [{names}]")

def _art_mask(im):
    """Return a mask of brand-significant pixels (white, coral, teal, or blue from Liquid Glass render)."""
    r, g, b = im.split()
    _on = lambda ch, test: ch.point(lambda v: 255 if test(v) else 0)
    white = ImageChops.darker(ImageChops.darker(_on(r, lambda v: v > 150), _on(g, lambda v: v > 150)), _on(b, lambda v: v > 150))
    coral = ImageChops.darker(_on(r, lambda v: v > 200), _on(g, lambda v: v < 140))
    teal  = ImageChops.darker(_on(g, lambda v: v > 180), _on(r, lambda v: v < 120))
    # blue: covers #2196F3 (33,150,243) used in the Liquid Glass two-bubbles render
    blue  = ImageChops.darker(_on(b, lambda v: v > 180), _on(r, lambda v: v < 100))
    return ImageChops.lighter(ImageChops.lighter(ImageChops.lighter(white, coral), teal), blue)


# --- Header artwork ---
print()
print("PRODUCT PAGE HEADER ARTWORK  (Tim uploads manually — no ASC API)")
print("-" * 40)
for key, spec in HEADERS.items():
    p = spec["file"]
    if not p.exists():
        report(FAIL, spec["label"], f"file not found: {p}")
        continue
    try:
        im = Image.open(p)
        im.load()
        if im.size != spec["size"]:
            report(FAIL, spec["label"], f"size {im.size} ≠ {spec['size']}")
            continue
        if im.mode != "RGB" or "A" in im.getbands():
            report(FAIL, spec["label"], f"mode {im.mode} — must be RGB, no alpha")
            continue
        # Safe-area check: all brand art must stay within the Apple safe zone
        sw, sh, sx, sy = spec["safe"]
        box = _art_mask(im).getbbox()
        if box is None:
            report(FAIL, spec["label"], "no brand art detected in image")
            continue
        x0, y0, x1, y1 = box[0], box[1], box[2] - 1, box[3] - 1
        in_safe = x0 >= sx and x1 <= sx + sw and y0 >= sy and y1 <= sy + sh
        if not in_safe:
            report(FAIL, spec["label"],
                   f"art ({x0},{y0})-({x1},{y1}) bleeds outside safe zone ({sx},{sy})-({sx+sw},{sy+sh})")
            continue
        report(PASS, spec["label"], f"{im.size[0]}×{im.size[1]} RGB  safe-area ok")
    except Exception as e:
        report(FAIL, spec["label"], str(e))

# --- Manual-only reminder ---
print()
print("MANUAL STEPS  (Tim enters in App Store Connect — not automatable)")
print("-" * 40)
print(f"{WARN}  Header artwork upload     ASC → App → App Store → Promotional Artwork")
print(f"       Recommendation: upload store/ios/header/universal-16x9-5244x2950.png")
print(f"       (fills both Header and Search Results placements in one upload)")
print(f"{WARN}  App Privacy label          ASC → App Privacy → Publish")
print(f"{WARN}  Age rating questionnaire   ASC → App Information → Age Rating → 13+")
print(f"{WARN}  Pricing & availability     ASC → Pricing (Free, US-only, manual release)")

# --- Summary ---
print()
print("=" * 70)
if failures == 0:
    print("PASS — all automatable assets are ready.  Complete manual steps above.")
else:
    print(f"FAIL — {failures} check(s) failed.  Fix before uploading.")
print("=" * 70)

sys.exit(1 if failures else 0)
