#!/usr/bin/env python3
"""Render App Store product page header assets — Liquid Glass concept E.
Specs (Apple creative assets): header 3840x1646 PNG safe 1646x661 @ (1097,493);
search results 3840x2560 safe 2168x1030 @ (836,765); universal 5244x2950 PNG safe 1402x962 @ (1921,660).
Logo: concept E — two speech bubbles (coral/teal) with Liquid Glass depth (specular, rim, shadow).
Usage (Python 3.11+, Pillow): python3 -m pip install -r scripts/requirements-header-assets.txt
      python3 scripts/render-header-assets.py   # writes store/ios/header/"""
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

OUT = Path("store/ios/header")
OUT.mkdir(parents=True, exist_ok=True)
PREVIEW = Path("docs/references/header-artwork-review")
PREVIEW.mkdir(parents=True, exist_ok=True)

BG1 = (10, 20, 60)     # deep navy
BG2 = (5, 10, 30)      # near-black at bottom
CORAL = (255, 107, 107)
TEAL  = (78, 205, 196)
BOLD = ("/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
REG  = ("/usr/share/fonts/opentype/inter/Inter-Regular.otf",  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")

_warned = set()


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


def _glass_bubble(canvas, cx, cy, r, color, tail, s):
    """Composite one Liquid Glass speech bubble onto RGBA canvas."""
    W, H = canvas.size

    # 1. Soft drop shadow — offset down-right, heavily blurred
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    so = int(r * 0.10)
    sd = ImageDraw.Draw(sh)
    sd.ellipse([(cx-r+so)*s, (cy-r+so)*s, (cx+r+so)*s, (cy+r+so)*s], fill=(0, 0, 0, 115))
    sd.polygon([(int((x+so)*s), int((y+so)*s)) for x, y in tail], fill=(0, 0, 0, 115))
    sh = sh.filter(ImageFilter.GaussianBlur(int(r * 0.22) * s))
    canvas.alpha_composite(sh)

    # 2. Bubble body — full opacity base fill
    bd = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bdd = ImageDraw.Draw(bd)
    bdd.ellipse([(cx-r)*s, (cy-r)*s, (cx+r)*s, (cy+r)*s], fill=color + (255,))
    bdd.polygon([(x*s, y*s) for x, y in tail], fill=color + (255,))
    canvas.alpha_composite(bd)

    # Circular mask for effects that must stay inside the bubble
    bmask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(bmask).ellipse([(cx-r)*s, (cy-r)*s, (cx+r)*s, (cy+r)*s], fill=255)

    # 3. Inner bottom darkening — glass depth (bottom of sphere is in shade)
    inner = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(inner).ellipse(
        [(cx - r)*s, (cy + int(r*0.1))*s, (cx + r)*s, (cy + int(r*1.5))*s],
        fill=(0, 0, 0, 90),
    )
    inner = inner.filter(ImageFilter.GaussianBlur(int(r * 0.30) * s))
    inner.putalpha(ImageChops.multiply(inner.split()[3], bmask))
    canvas.alpha_composite(inner)

    # 4. White rim border — glass edge
    rim = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(rim).ellipse(
        [(cx-r)*s, (cy-r)*s, (cx+r)*s, (cy+r)*s],
        outline=(255, 255, 255, 185),
        width=max(3, int(r * 0.028)) * s,
    )
    canvas.alpha_composite(rim)

    # 5. Broad specular area — soft white glow in upper-center of sphere
    spec = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sw2 = int(r * 0.60) * s
    sh2 = int(r * 0.38) * s
    spx = (cx - int(r * 0.12)) * s
    spy = (cy - int(r * 0.27)) * s
    ImageDraw.Draw(spec).ellipse([spx - sw2, spy - sh2, spx + sw2, spy + sh2], fill=(255, 255, 255, 140))
    spec = spec.filter(ImageFilter.GaussianBlur(int(r * 0.17) * s))
    spec.putalpha(ImageChops.multiply(spec.split()[3], bmask))
    canvas.alpha_composite(spec)

    # 6. Point highlight — bright pinprick at upper-left (peak of reflection)
    dr = int(r * 0.11) * s
    dx = (cx - int(r * 0.32)) * s
    dy = (cy - int(r * 0.43)) * s
    dot = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(dot).ellipse([dx - dr, dy - dr, dx + dr, dy + dr], fill=(255, 255, 255, 240))
    dot = dot.filter(ImageFilter.GaussianBlur(dr // 2))
    dot.putalpha(ImageChops.multiply(dot.split()[3], bmask))
    canvas.alpha_composite(dot)


def mark(h):
    """Liquid Glass concept E: two overlapping speech bubbles with glass depth."""
    s = 4
    W = H = 1024 * s
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    r = 256
    # coral left (behind), teal right (in front) — draw behind first
    bubbles = [
        (380, 490, CORAL, [(380, 730), (300, 870), (460, 760)]),
        (644, 490, TEAL,  [(644, 730), (564, 760), (724, 870)]),
    ]
    for cx, cy, color, tail in bubbles:
        _glass_bubble(out, cx, cy, r, color, tail, s)

    out = out.crop(out.getbbox())
    w = round(out.width * h / out.height)
    return out.resize((w, h), Image.LANCZOS)


def background(W, H):
    img = Image.new("RGB", (W, H))
    px = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        px.line([(0, y), (W, y)], fill=tuple(round(BG1[i] * (1 - t) + BG2[i] * t) for i in range(3)))
    # Soft color glows from coral (bottom-left) and teal (top-right)
    glow = Image.new("RGB", (W, H), (0, 0, 0))
    g = ImageDraw.Draw(glow)
    r = int(H * 0.55)
    g.ellipse([-r * 0.4, H * 0.55, r * 1.2, H * 0.55 + r * 1.2], fill=tuple(c // 3 for c in CORAL))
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
