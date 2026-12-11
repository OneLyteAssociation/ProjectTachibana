"""Build the Tachibana wordmark and app icon as SVG paths from Poppins.

Run: /tmp/fontenv/bin/python scripts/make-logo.py
The font is not shipped. The output is vector paths in public/.
"""
import os
import sys

from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen

FONT = "/tmp/logos/Poppins-SemiBold.ttf"
LAVENDER = "#c2bcf4"
GREEN = "#12eeb4"
OUT = os.path.join(os.path.dirname(__file__), "..", "public")

font = TTFont(FONT)
cmap = font.getBestCmap()
glyphset = font.getGlyphSet()
hmtx = font["hmtx"]
upm = font["head"].unitsPerEm

X_HEIGHT = font["OS/2"].sxHeight or 520
CAP = font["OS/2"].sCapHeight or 700


def glyph_name(ch):
    name = cmap.get(ord(ch))
    if name is None:
        raise SystemExit(f"missing glyph for {ch}")
    return name


def contours(gname):
    """Return (kept recording ops, list of removed dot centers)."""
    pen = RecordingPen()
    glyphset[gname].draw(pen)
    blocks, cur = [], []
    for op in pen.value:
        if op[0] == "moveTo" and cur:
            blocks.append(cur)
            cur = []
        cur.append(op)
        if op[0] == "closePath":
            blocks.append(cur)
            cur = []
    if cur:
        blocks.append(cur)

    def bbox(block):
        bp = BoundsPen(glyphset)
        for op in block:
            getattr(bp, op[0])(*op[1])
        return bp.bounds

    kept, dots = [], []
    for block in blocks:
        b = bbox(block)
        if b and b[1] >= X_HEIGHT * 0.98 and len(blocks) > 1:
            dots.append(((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, max(b[2] - b[0], b[3] - b[1])))
        else:
            kept.append(block)
    return kept, dots


def glyph(ch, dotless=None):
    gname = glyph_name(dotless or ch) if dotless and ord(dotless) in cmap else glyph_name(ch)
    return gname


def draw_text(text, tracking=0.0, dotless_map=None):
    """Return list of (latin char, svg path data, x offset, advance, dot info)."""
    dotless_map = dotless_map or {}
    out = []
    x = 0.0
    for ch in text:
        gname = glyph(ch, dotless_map.get(ch))
        kept, dots = contours(gname)
        if not dots and ch in ("i", "j") and gname != glyph_name(ch):
            # dotless form: read the dot from the normal glyph for the diamond
            _, dots = contours(glyph_name(ch))
        pen = SVGPathPen(glyphset)
        for block in kept:
            for op in block:
                getattr(pen, op[0])(*op[1])
        dot = None
        if dots and ch in ("i", "j"):
            cx, cy, size = max(dots, key=lambda d: d[1])
            dot = (x + cx, cy, size)
        adv = hmtx[gname][0]
        out.append(
            {
                "ch": ch,
                "path": pen.getCommands(),
                "x": x,
                "adv": adv,
                "dot": dot,
                "name": gname,
            }
        )
        x += adv + tracking
    return out, x


def bbox_of(letters):
    xs, ys = [], []
    for item in letters:
        bp = BoundsPen(glyphset)
        glyphset[item["name"]].draw(bp)
        if bp.bounds:
            x0, y0, x1, y1 = bp.bounds
            xs += [item["x"] + x0, item["x"] + x1]
            ys += [y0, y1]
    return min(xs), min(ys), max(xs), max(ys)


def build_wordmark(path, left="project", right="tachibana"):
    tracking = -0.012 * upm
    a, wa = draw_text(left, tracking, {"j": "\u0237", "i": "\u0131"})
    b, wb = draw_text(right, tracking, {"j": "\u0237", "i": "\u0131"})
    offset = wa
    for item in b:
        item["x"] += offset
        if item["dot"]:
            item["dot"] = (item["dot"][0] + offset, item["dot"][1], item["dot"][2])
    letters = a + b
    x0, y0, x1, y1 = bbox_of(letters)
    pad = 14
    vx, vy = x0 - pad, -(y1 + pad)
    vw, vh = (x1 - x0) + pad * 2, (y1 - y0) + pad * 2

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vx:.0f} {vy:.0f} {vw:.0f} {vh:.0f}" role="img" aria-label="project tachibana">'
    ]
    for group, color in ((a, LAVENDER), (b, GREEN)):
        parts.append(f'<g fill="{color}">')
        for item in group:
            parts.append(
                f'<path transform="translate({item["x"]:.1f} 0) scale(1 -1)" d="{item["path"]}"/>'
            )
        parts.append("</g>")
    # diamond tittles
    for item in letters:
        if not item["dot"]:
            continue
        cx, cy, size = item["dot"]
        color = LAVENDER if item in a else GREEN
        half = size * 0.58
        parts.append(
            f'<rect fill="{color}" x="{cx - half:.1f}" y="{-(cy + half):.1f}" '
            f'width="{half * 2:.1f}" height="{half * 2:.1f}" '
            f'transform="rotate(45 {cx:.1f} {-cy:.1f})"/>'
        )
    parts.append("</svg>")
    with open(path, "w") as fh:
        fh.write("".join(parts) + "\n")
    print("wordmark", vw, vh, "ratio", vw / vh)


def build_icon(path, top="pj", bottom="tb"):
    tracking = -0.02 * upm
    lines = []
    for text in (top, bottom):
        letters, width = draw_text(text, tracking, {})
        x0, y0, x1, y1 = bbox_of(letters)
        lines.append({"letters": letters, "x0": x0, "y0": y0, "x1": x1, "y1": y1, "w": width})

    widest = max(l["x1"] - l["x0"] for l in lines)
    gaps = 22.0
    raw_heights = [l["y1"] - l["y0"] for l in lines]
    scale = min(312.0 / widest, (410.0 - gaps) / sum(raw_heights))
    heights = [h * scale for h in raw_heights]
    total = sum(heights) + gaps
    top_y = 256 - total / 2

    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Project Tachibana">',
        '<rect width="512" height="512" rx="104" fill="#ffffff"/>',
    ]
    cursor = top_y
    for line, height, color in zip(lines, heights, (LAVENDER, GREEN)):
        # vertical position: place the line box top at cursor
        y_top_font = line["y1"]
        ty = cursor + y_top_font * scale
        tx = 256 - ((line["x1"] - line["x0"]) * scale) / 2 - line["x0"] * scale
        parts.append(f'<g transform="translate({tx:.2f} {ty:.2f}) scale({scale:.4f} {-scale:.4f})">')
        parts.append(f'<g fill="{color}">')
        for item in line["letters"]:
            parts.append(f'<path transform="translate({item["x"]:.1f} 0)" d="{item["path"]}"/>')
        parts.append("</g>")
        for item in line["letters"]:
            if not item["dot"]:
                continue
            cx, cy, size = item["dot"]
            half = size * 0.58
            dx = cx
            parts.append(
                f'<rect fill="{color}" x="{dx - half:.1f}" y="{cy - half:.1f}" '
                f'width="{half * 2:.1f}" height="{half * 2:.1f}" '
                f'transform="rotate(45 {dx:.1f} {cy:.1f})"/>'
            )
        parts.append("</g>")
        cursor += height + gaps
    parts.append("</svg>")
    with open(path, "w") as fh:
        fh.write("".join(parts) + "\n")
    print("icon", total)


os.makedirs(OUT, exist_ok=True)
build_wordmark(os.path.join(OUT, "wordmark.svg"))
build_icon(os.path.join(OUT, "favicon.svg"))
