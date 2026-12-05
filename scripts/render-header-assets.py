#!/usr/bin/env python3
"""Render App Store product page header assets — Liquid Glass concept E.
Specs (Apple creative assets): header 3840x1646 PNG safe 1646x661 @ (1097,493);
search results 3840x2560 safe 2168x1030 @ (836,765); universal 5244x2950 PNG safe 1402x962 @ (1921,660).
Logo: concept E art from docs/references/icon-liquid-glass-concepts/E-two-bubbles-1024.png
Usage (Python 3.11+, Pillow): python3 -m pip install -r scripts/requirements-header-assets.txt
      python3 scripts/render-header-assets.py   # writes store/ios/header/"""
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

OUT = Path("store/ios/header")
OUT.mkdir(parents=True, exist_ok=True)
PREVIEW = Path("docs/references/header-artwork-review")
PREVIEW.mkdir(parents=True, exist_ok=True)

SOURCE_E = Path("docs/references/icon-liquid-glass-concepts/E-two-bubbles-1024.png")

# Navy→purple glass gradient matching the reference E artwork background
BG1 = (38, 55, 175)   # navy blue top  (reference corners: ~40, 58, 180)
BG2 = (10, 15, 65)    # dark navy bottom (reference bottom-right: ~15, 22, 80)
CORAL = (255, 107, 107)
TEAL  = (78, 205, 196)
BOLD = ("/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
REG  = ("/usr/share/fonts/opentype/inter/Inter-Regular.otf",  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")

_warned = set()
_BUBBLES_CACHE = None


def font(candidates, size):
    for candidate in candidates:
        try:
            f = ImageFont.truetype(candidate, size)
            if "inter" not in candidate.lower() and candidate not in _warned:
                _warned.add(candidate)
                print(f"WARNING: Inter not found, using {candidate}; assets will differ from the committed typeface", file=sys.stderr)
            return f
        except OSError:
            continue
    raise RuntimeError(f"None of the required fonts are available: {', '.join(candidates)}")


def _extract_bubbles():
    """Load concept E reference art, make the glass background transparent.

    Uses channel-wise colour detection: coral (R-dominant), teal (G+B-dominant),
    and specular highlights (all channels high) are kept opaque; blue/purple
    background pixels are made transparent.  A small Gaussian blur softens the
    alpha edge so the artwork composites smoothly onto generated backgrounds.
    """
    src = Image.open(SOURCE_E).convert("RGBA")
    r, g, b, _ = src.split()

    # Coral bubble: R > 160 AND B < 160  (red-dominant, clearly not blue)
    coral = ImageChops.darker(
        r.point(lambda v: 255 if v > 160 else 0),
        b.point(lambda v: 255 if v < 160 else 0),
    )
    # Teal bubble: G > 160 AND B > 160  (both high — background has neither)
    teal = ImageChops.darker(
        g.point(lambda v: 255 if v > 160 else 0),
        b.point(lambda v: 255 if v > 160 else 0),
    )
    # Specular highlight inside bubbles: R > 185 AND G > 165 AND B > 150
    hi = ImageChops.darker(
        ImageChops.darker(
            r.point(lambda v: 255 if v > 185 else 0),
            g.point(lambda v: 255 if v > 165 else 0),
        ),
        b.point(lambda v: 255 if v > 150 else 0),
    )
    # Union: any bubble class → opaque
    alpha = ImageChops.lighter(ImageChops.lighter(coral, teal), hi)
    # Soften edges for smooth compositing
    alpha = alpha.filter(ImageFilter.GaussianBlur(2.5))
    src.putalpha(alpha)
    # Crop to the bounding box of non-transparent pixels
    bbox = src.getchannel("A").point(lambda v: 255 if v > 10 else 0).getbbox()
    return src.crop(bbox) if bbox else src


def mark(h):
    """Scale concept E reference art to height h, preserving aspect ratio."""
    global _BUBBLES_CACHE
    if _BUBBLES_CACHE is None:
        _BUBBLES_CACHE = _extract_bubbles()
    art = _BUBBLES_CACHE
    w = round(art.width * h / art.height)
    return art.resize((w, h), Image.LANCZOS)


def background(W, H):
    img = Image.new("RGB", (W, H))
    px = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        px.line([(0, y), (W, y)], fill=tuple(round(BG1[i] * (1 - t) + BG2[i] * t) for i in range(3)))
    # Purple glow at bottom-left and teal glow at top-right, matching the reference glass look
    glow = Image.new("RGB", (W, H), (0, 0, 0))
    g = ImageDraw.Draw(glow)
    r = int(H * 0.55)
    g.ellipse([-r * 0.4, H * 0.5, r * 1.2, H * 0.5 + r * 1.2], fill=(55, 15, 90))
    g.ellipse([W - r * 1.2, -r * 0.5, W + r * 0.4, r * 0.7], fill=tuple(c // 3 for c in TEAL))
    glow = glow.filter(ImageFilter.GaussianBlur(H // 7))
    return ImageChops.add(img, glow)


def annotate(img, safe, scale=0.25):
    """Return a downscaled copy with the Apple safe-area box drawn."""
    sw, sh, sx, sy = safe
    preview = img.copy()
    d = ImageDraw.Draw(preview)
    lw = max(6, img.width // 300)
    d.rectangle([sx, sy, sx + sw - 1, sy + sh - 1], outline=(220, 30, 30), width=lw)
    nw = round(img.width * scale)
    nh = round(img.height * scale)
    return preview.resize((nw, nh), Image.LANCZOS)


def compose(W, H, safe, name, stacked=False):
    sw, sh, sx, sy = safe
    img = background(W, H)
    d = ImageDraw.Draw(img)

    if stacked:
        mh = int(sh * 0.46)
        m = mark(mh)
        size = int(sh * 0.17)
        while True:
            fb = font(BOLD, size)
            if d.textlength("Would You Rather?", font=fb) <= sw:
                break
            size -= 4
        rs = int(size * 0.42)
        while font(REG, rs).getlength("Turn boredom into real conversation") > sw:
            rs -= 2
        fr = font(REG, rs)
        gap = int(sh * 0.06)
        total = m.height + gap + int(size * 1.2) + int(size * 0.6)
        top = sy + (sh - total) // 2
        img.paste(m, (sx + (sw - m.width) // 2, top), m)
        ty = top + m.height + gap
        d.text((sx + sw / 2, ty), "Would You Rather?", font=fb, fill="white", anchor="ma")
        d.text((sx + sw / 2, ty + int(size * 1.2)), "Turn boredom into real conversation", font=fr, fill=(200, 206, 255), anchor="ma")
    else:
        mh = int(sh * 0.92)
        m = mark(mh)
        gap = int(sh * 0.12)
        tx = sx + m.width + gap
        tw = sx + sw - tx
        size = int(sh * 0.30)
        while True:
            fb = font(BOLD, size)
            if max(d.textlength("Would You", font=fb), d.textlength("Rather?", font=fb)) <= tw:
                break
            size -= 4
        tag = "Turn boredom into real conversation"
        rs = int(size * 0.42)
        while font(REG, rs).getlength(tag) > tw:
            rs -= 2
        fr = font(REG, rs)
        th = int(size * 2.05) + int(size * 0.42 * 1.5)
        top = sy + (sh - th) // 2
        img.paste(m, (sx, sy + (sh - m.height) // 2), m)
        d.text((tx, top), "Would You", font=fb, fill="white")
        d.text((tx, top + int(size * 1.05)), "Rather?", font=fb, fill="white")
        d.text((tx, top + int(size * 2.15)), "Turn boredom into real conversation", font=fr, fill=(200, 206, 255))

    assert img.mode == "RGB"
    img.save(OUT / f"{name}.png", optimize=True)
    print(f"wrote {name}.png", file=sys.stderr)

    # Annotated preview for issue review
    prev = annotate(img, safe)
    prev.save(PREVIEW / f"{name.split('-')[0]}-annotated.png", optimize=True)
    print(f"wrote {name.split('-')[0]}-annotated.png (preview)", file=sys.stderr)
    return img, safe


SPECS = [
    (3840, 1646, (1646, 661, 1097, 493),  "header-21x9-3840x1646",   False),
    (3840, 2560, (2168, 1030, 836, 765),  "search-3x2-3840x2560",    False),
    (5244, 2950, (1402, 962, 1921, 660),  "universal-16x9-5244x2950", True),
]

for args in SPECS:
    compose(*args)
