#!/usr/bin/env python3
"""Render App Store product page header assets (no alpha, art inside the safe area).
Specs (Apple creative assets): header 3840x1646 PNG safe 1646x661 @ (1097,493);
search results 3840x2560 safe 2168x1030 @ (836,765); universal 5244x2950 PNG safe 1402x962 @ (1921,660).
Usage (Python 3.11 or newer, Pillow 13): python3 -m pip install -r scripts/requirements-header-assets.txt
       python3 scripts/render-header-assets.py   # writes store/ios/header/"""
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont
OUT = Path("store/ios/header")   # fixed output folder (no command-line path)
OUT.mkdir(parents=True, exist_ok=True)
BG1, BG2 = (26, 35, 126), (13, 18, 70)   # indigo, same as the app icon
CORAL, TEAL = (255, 107, 107), (78, 205, 196)
BOLD = ("/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
REG = ("/usr/share/fonts/opentype/inter/Inter-Regular.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")

_warned = set()

def font(candidates, size):
    for candidate in candidates:
        try:
            f = ImageFont.truetype(candidate, size)
            if "inter" not in candidate.lower() and candidate not in _warned:
                _warned.add(candidate); print(f"WARNING: Inter not found, using {candidate}; assets will differ from the committed typeface", file=sys.stderr)
            return f
        except OSError:
            continue
    raise RuntimeError(f"None of the required fonts are available: {', '.join(candidates)}")

def mark(h):
    s = 4; c = Image.new("RGBA", (1024*s, 1024*s), (0, 0, 0, 0)); d = ImageDraw.Draw(c)
    def line(a, b, w):
        d.line([(a[0]*s, a[1]*s), (b[0]*s, b[1]*s)], fill=(255, 255, 255, 255), width=w*s)
        for p in (a, b): d.ellipse([(p[0]-w/2)*s, (p[1]-w/2)*s, (p[0]+w/2)*s, (p[1]+w/2)*s], fill=(255, 255, 255, 255))
    line((232, 245), (512, 560), 96); line((792, 245), (512, 560), 96); line((512, 560), (512, 900), 96)
    for p, col in (((232, 246), CORAL), ((792, 246), TEAL)):
        d.ellipse([(p[0]-96)*s, (p[1]-96)*s, (p[0]+96)*s, (p[1]+96)*s], fill=col + (255,))
    c = c.crop(c.getbbox()); w = round(c.width * h / c.height)
    return c.resize((w, h), Image.LANCZOS)

def background(W, H):
    img = Image.new("RGB", (W, H)); px = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H; px.line([(0, y), (W, y)], fill=tuple(round(BG1[i]*(1-t) + BG2[i]*t) for i in range(3)))
    glow = Image.new("RGB", (W, H), (0, 0, 0)); g = ImageDraw.Draw(glow)   # soft color glows in the auxiliary area
    r = int(H * .55)
    g.ellipse([-r*.4, H*.55, r*1.2, H*.55 + r*1.2], fill=tuple(c//3 for c in CORAL))
    g.ellipse([W - r*1.2, -r*.5, W + r*.4, r*.7], fill=tuple(c//3 for c in TEAL))
    glow = glow.filter(ImageFilter.GaussianBlur(H // 8))
    return ImageChops.add(img, glow)

def compose(W, H, safe, name, stacked=False):
    sw, sh, sx, sy = safe
    img = background(W, H); d = ImageDraw.Draw(img)
    if stacked:                                   # tall safe area: mark above, title below
        mh = int(sh * .46); m = mark(mh)
        size = int(sh * .17)
        while True:
            fb = font(BOLD, size)
            if d.textlength("Would You Rather?", font=fb) <= sw: break
            size -= 4
        rs = int(size * .42)
        while font(REG, rs).getlength("Turn boredom into real conversation") > sw: rs -= 2
        fr = font(REG, rs)
        gap = int(sh * .06); total = m.height + gap + int(size * 1.2) + int(size * .6)
        top = sy + (sh - total) // 2
        img.paste(m, (sx + (sw - m.width) // 2, top), m)
        ty = top + m.height + gap
        d.text((sx + sw / 2, ty), "Would You Rather?", font=fb, fill="white", anchor="ma")
        d.text((sx + sw / 2, ty + int(size * 1.2)), "Turn boredom into real conversation", font=fr, fill=(200, 206, 255), anchor="ma")
        assert img.mode == "RGB"; img.save(OUT / f"{name}.png", optimize=True); return
    mh = int(sh * .92); m = mark(mh)
    gap = int(sh * .12); tx = sx + m.width + gap; tw = sx + sw - tx
    size = int(sh * .30)
    while True:                                   # fit two-line title inside the safe width
        fb = font(BOLD, size)
        if max(d.textlength("Would You", font=fb), d.textlength("Rather?", font=fb)) <= tw: break
        size -= 4
    tag = "Turn boredom into real conversation"; rs = int(size * .42)
    while font(REG, rs).getlength(tag) > tw: rs -= 2   # tagline must fit the safe width too
    fr = font(REG, rs)
    th = int(size * 2.05) + int(size * .42 * 1.5)
    block_h = th; top = sy + (sh - block_h) // 2
    img.paste(m, (sx, sy + (sh - m.height) // 2), m)
    d.text((tx, top), "Would You", font=fb, fill="white")
    d.text((tx, top + int(size * 1.05)), "Rather?", font=fb, fill="white")
    d.text((tx, top + int(size * 2.15)), "Turn boredom into real conversation", font=fr, fill=(200, 206, 255))
    assert img.mode == "RGB"; img.save(OUT / f"{name}.png", optimize=True)

compose(3840, 1646, (1646, 661, 1097, 493), "header-21x9-3840x1646")
compose(3840, 2560, (2168, 1030, 836, 765), "search-3x2-3840x2560")
compose(5244, 2950, (1402, 962, 1921, 660), "universal-16x9-5244x2950", stacked=True)
