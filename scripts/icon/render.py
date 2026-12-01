#!/usr/bin/env python3
"""Render icon concept SVG layers into PNG previews and a contact sheet.

Produces for each concept:
  default-1024.png  dark-1024.png  tinted-1024.png
  default-180.png   dark-180.png   tinted-180.png
  default-60.png    dark-60.png    tinted-60.png

Then builds contact-sheet.png (4 concepts × 3 appearances) in design/icon/_renders/.

NOTE: These previews approximate the system-rendered look.
Liquid Glass effects (transparency, specular highlights, corner radius) require
Xcode / Icon Composer on macOS and are NOT represented here.
"""
import os
import sys
import json
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

REPO_ROOT = Path(__file__).resolve().parents[2]
DESIGN_DIR = REPO_ROOT / "design" / "icon"
OUT_DIR = DESIGN_DIR / "_renders"
OUT_DIR.mkdir(parents=True, exist_ok=True)

CONCEPTS = ["split-path", "two-bubbles", "coin-split", "arrow-pair"]
SIZES = [1024, 180, 60]

# Dark/tinted background overrides per concept (matches background.json)
BG_OVERRIDES = {
    "split-path": {
        "default": "#1A237E",
        "dark":    "#0D1442",
        "tinted":  "#4A4A4A",
    },
    "two-bubbles": {
        "default": "#0D1B2A",
        "dark":    "#050C14",
        "tinted":  "#1A1A1A",
    },
    "coin-split": {
        "default": "#111111",
        "dark":    "#050505",
        "tinted":  "#0F0F0F",
    },
    "arrow-pair": {
        "default": "#1B5E20",
        "dark":    "#0A2E0E",
        "tinted":  "#1A1A1A",
    },
}

# Shape color desaturation for tinted mode — map vivid fills to grays
TINTED_FILLS = {
    # split-path
    "#FFFFFF": "#D0D0D0",
    "#FF6B6B": "#A0A0A0",
    "#4ECDC4": "#707070",
    # two-bubbles
    "#FF5722": "#A8A8A8",
    "#2196F3": "#606060",
    # coin-split
    "#F5A623": "#CCCCCC",
    "#1565C0": "#555555",
    # arrow-pair
    "#FF8F00": "#B0B0B0",
    "#7B1FA2": "#6A6A6A",
}


def hex_to_tuple(h: str) -> tuple:
    h = h.lstrip("#")
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))


def svg_with_overrides(svg_path: Path, bg_color: str | None, fill_map: dict) -> str:
    """Return SVG content with colors substituted."""
    text = svg_path.read_text()
    if bg_color:
        # Replace background rect fill
        import re
        text = re.sub(
            r'(<rect[^>]*width="1024"[^>]*height="1024"[^>]*fill=")[^"]*(")',
            lambda m: m.group(1) + bg_color + m.group(2),
            text,
        )
        text = re.sub(
            r'(<rect[^>]*height="1024"[^>]*width="1024"[^>]*fill=")[^"]*(")',
            lambda m: m.group(1) + bg_color + m.group(2),
            text,
        )
    for old, new in fill_map.items():
        text = text.replace(f'fill="{old}"', f'fill="{new}"')
        text = text.replace(f'stroke="{old}"', f'stroke="{new}"')
    return text


def render_svg_to_png(svg_text: str, out_path: Path, size: int = 1024):
    """Render SVG text to PNG via rsvg-convert at the given size."""
    with tempfile.NamedTemporaryFile(suffix=".svg", mode="w", delete=False) as f:
        f.write(svg_text)
        tmp = f.name
    try:
        subprocess.run(
            ["rsvg-convert", "-w", str(size), "-h", str(size),
             "-o", str(out_path), tmp],
            check=True,
            capture_output=True,
        )
    finally:
        os.unlink(tmp)


def composite_layers(layer_pngs: list[Path], out_path: Path):
    """Composite layer PNGs top-to-bottom using PIL."""
    if not layer_pngs:
        return
    base = Image.open(layer_pngs[0]).convert("RGBA")
    for lp in layer_pngs[1:]:
        layer = Image.open(lp).convert("RGBA")
        base = Image.alpha_composite(base, layer)
    # Convert to RGB (no alpha for final marketing icon)
    final = Image.new("RGB", base.size, (0, 0, 0))
    final.paste(base, mask=base.split()[3])
    final.save(out_path, "PNG")


def render_concept(concept: str, appearance: str, size: int) -> Path:
    """Render one concept/appearance/size combo. Returns output path."""
    concept_dir = DESIGN_DIR / concept
    out_name = f"{concept}-{appearance}-{size}.png"
    out_path = OUT_DIR / out_name

    bg_color = BG_OVERRIDES[concept][appearance]
    fill_map = TINTED_FILLS if appearance == "tinted" else {}

    layer_files = sorted(concept_dir.glob("layer-*.svg"))
    if not layer_files:
        print(f"  WARNING: no layer files in {concept_dir}")
        return out_path

    layer_pngs = []
    with tempfile.TemporaryDirectory() as tmpdir:
        for i, lf in enumerate(layer_files):
            is_bg = lf.name == "layer-bg.svg"
            svg_text = svg_with_overrides(
                lf,
                bg_color if is_bg else None,
                fill_map,
            )
            png_path = Path(tmpdir) / f"layer_{i:02d}.png"
            render_svg_to_png(svg_text, png_path, size=1024)
            layer_pngs.append(png_path)

        composite_layers(layer_pngs, out_path)

    # Downscale if needed
    if size != 1024:
        img = Image.open(out_path)
        img = img.resize((size, size), Image.LANCZOS)
        img.save(out_path, "PNG")

    return out_path


def build_contact_sheet():
    """Build 4-concept × 3-appearance contact sheet at 1024px per cell."""
    appearances = ["default", "dark", "tinted"]
    cell = 300
    padding = 20
    label_h = 30
    ncols = len(appearances)
    nrows = len(CONCEPTS)
    sheet_w = ncols * (cell + padding) + padding
    sheet_h = nrows * (cell + padding + label_h) + padding + label_h

    sheet = Image.new("RGB", (sheet_w, sheet_h), (30, 30, 30))
    draw = ImageDraw.Draw(sheet)

    # Header labels
    for ci, app in enumerate(appearances):
        x = padding + ci * (cell + padding) + cell // 2
        draw.text((x, padding // 2), app.upper(), fill=(200, 200, 200), anchor="mm")

    for ri, concept in enumerate(CONCEPTS):
        y_base = padding + label_h + ri * (cell + padding + label_h)
        draw.text(
            (padding // 2, y_base + cell // 2),
            concept.replace("-", "\n"),
            fill=(180, 180, 180),
        )
        for ci, app in enumerate(appearances):
            src = OUT_DIR / f"{concept}-{app}-1024.png"
            if not src.exists():
                print(f"  MISSING: {src}")
                continue
            img = Image.open(src).resize((cell, cell), Image.LANCZOS)
            x = padding + ci * (cell + padding)
            sheet.paste(img, (x, y_base))

    sheet_path = OUT_DIR / "contact-sheet.png"
    sheet.save(sheet_path, "PNG")
    print(f"Contact sheet → {sheet_path}")
    return sheet_path


def main():
    appearances = ["default", "dark", "tinted"]
    for concept in CONCEPTS:
        print(f"\n── {concept}")
        for app in appearances:
            for size in SIZES:
                out = render_concept(concept, app, size)
                print(f"  {app:8s} {size:4d}px → {out.name}")

    print("\n── contact sheet")
    build_contact_sheet()
    print("\nDone. NOTE: previews approximate system look only.")
    print("Liquid Glass effects require Xcode / Icon Composer on macOS.")


if __name__ == "__main__":
    main()
