#!/usr/bin/env python3
"""Render App Store product page header assets (no alpha, art inside the safe area).
Specs (Apple creative assets): header 3840x1646 PNG safe 1646x661 @ (1097,493);
search results 3840x2560 safe 2168x1030 @ (836,765); universal 5244x2950 PNG safe 1402x962 @ (1921,660).
Logo: concept E — two speech bubbles (coral #FF6B6B, teal #4ECDC4) on deep navy.
Usage (Python 3.11 or newer, Pillow): python3 scripts/render-header-assets.py   # writes store/ios/header/"""
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont
OUT = Path("store/ios/header")
OUT.mkdir(parents=True, exist_ok=True)
BG1, BG2 = (13, 27, 42), (5, 12, 20)    # deep navy gradient (#0D1B2A → #050C14)
CORAL, TEAL = (255, 107, 107), (78, 205, 196)
BOLD = ("/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
REG = ("/usr/share/fonts/opentype/inter/Inter-Regular.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")

_warned = set()

def font(candidates, size):
    for candidate in candidates:
        try:
            f = ImageFont.truetype(candidate, size)
            if "inter" not in candidate.lower() and candidate not in _warned:
                _warned.add(candidate); print(f"WARNING: Inter not found, using {candidate}", file=sys.stderr)
            return f
        except OSError:
            continue
    raise RuntimeError(f"None of the required fonts are available: {', '.join(candidates)}")

def mark(h):
    """Render concept E: two overlapping speech bubbles, coral (behind) + teal (in front)."""
    s = 4
    # 1024×1024 source canvas: left bubble cx=380 cy=490 r=256, right cx=644 cy=490 r=256
    c = Image.new("RGBA", (1024 * s, 1024 * s), (0, 0, 0, 0))
    d = ImageDraw.Draw(c)
    r = 256

    def bubble(cx, cy, color, tail_pts):
        d.ellipse(
            [(cx - r) * s, (cy - r) * s, (cx + r) * s, (cy + r) * s],
            fill=color + (255,),
        )
        d.polygon([(x * s, y * s) for x, y in tail_pts], fill=color + (255,))

    # Coral bubble (left, behind) — draw first
    bubble(380, 490, CORAL, [(380, 730), (300, 870), (460, 760)])
    # Teal bubble (right, in front) — draw on top
    bubble(644, 490, TEAL, [(644, 730), (564, 760), (724, 870)])

    c = c.crop(c.getbbox())
    w = round(c.width * h / c.height)
    return c.resize((w, h), Image.LANCZOS)

def background(W, H):
    img = Image.new("RGB", (W, H))
    px = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        px.line([(0, y), (W, y)], fill=tuple(round(BG1[i] * (1 - t) + BG2[i] * t) for i in range(3)))
    glow = Image.new("RGB", (W, H), (0, 0, 0))
    g = ImageDraw.Draw(glow)
    r = int(H * .55)
    g.ellipse([-r * .4, H * .55, r * 1.2, H * .55 + r * 1.2], fill=tuple(c // 3 for c in CORAL))
    g.ellipse([W - r * 1.2, -r * .5, W + r * .4, r * .7], fill=tuple(c // 3 for c in TEAL))
    glow = glow.filter(ImageFilter.GaussianBlur(H // 8))
    return ImageChops.add(img, glow)

def compose(W, H, safe, name, stacked=False):
    sw, sh, sx, sy = safe
    img = background(W, H)
    d = ImageDraw.Draw(img)
    if stacked:
        mh = int(sh * .46)
        m = mark(mh)
        size = int(sh * .17)
        while True:
            fb = font(BOLD, size)
            if d.textlength("Would You Rather?", font=fb) <= sw:
                break
            size -= 4
        rs = int(size * .42)
        while font(REG, rs).getlength("Turn boredom into real conversation") > sw:
            rs -= 2
        fr = font(REG, rs)
        gap = int(sh * .06)
        total = m.height + gap + int(size * 1.2) + int(size * .6)
        top = sy + (sh - total) // 2
        img.paste(m, (sx + (sw - m.width) // 2, top), m)
        ty = top + m.height + gap
        d.text((sx + sw / 2, ty), "Would You Rather?", font=fb, fill="white", anchor="ma")
        d.text((sx + sw / 2, ty + int(size * 1.2)), "Turn boredom into real conversation", font=fr, fill=(200, 206, 255), anchor="ma")
        assert img.mode == "RGB"
        img.save(OUT / f"{name}.png", optimize=True)
        return
    mh = int(sh * .92)
    m = mark(mh)
    gap = int(sh * .12)
    tx = sx + m.width + gap
    tw = sx + sw - tx
    size = int(sh * .30)
    while True:
        fb = font(BOLD, size)
        if max(d.textlength("Would You", font=fb), d.textlength("Rather?", font=fb)) <= tw:
            break
        size -= 4
    tag = "Turn boredom into real conversation"
    rs = int(size * .42)
    while font(REG, rs).getlength(tag) > tw:
        rs -= 2
    fr = font(REG, rs)
    th = int(size * 2.05) + int(size * .42 * 1.5)
    block_h = th
    top = sy + (sh - block_h) // 2
    img.paste(m, (sx, sy + (sh - m.height) // 2), m)
    d.text((tx, top), "Would You", font=fb, fill="white")
    d.text((tx, top + int(size * 1.05)), "Rather?", font=fb, fill="white")
    d.text((tx, top + int(size * 2.15)), "Turn boredom into real conversation", font=fr, fill=(200, 206, 255))
    assert img.mode == "RGB"
    img.save(OUT / f"{name}.png", optimize=True)

compose(3840, 1646, (1646, 661, 1097, 493), "header-21x9-3840x1646")
print("wrote header-21x9-3840x1646.png", file=sys.stderr)
compose(3840, 2560, (2168, 1030, 836, 765), "search-3x2-3840x2560")
print("wrote search-3x2-3840x2560.png", file=sys.stderr)
compose(5244, 2950, (1402, 962, 1921, 660), "universal-16x9-5244x2950", stacked=True)
print("wrote universal-16x9-5244x2950.png", file=sys.stderr)
