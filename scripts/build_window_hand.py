"""Rebuild the embedded Glass font: uv run scripts/build_window_hand.py.

Centerlines are written in the same downward SVG coordinates as the signature.
MessySharpie supplies the letter spacing and line metrics (SIL OFL 1.1).
"""
# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools==4.69.1", "brotli==1.2.1", "skia-pathops==0.9.2"]
# ///

from pathlib import Path
from xml.etree import ElementTree
import json
import re

import pathops
from fontTools import agl
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.svgLib.path import parse_path
from fontTools.ttLib import TTFont

SITE = Path(__file__).resolve().parents[1] / "landing_page"
# Pen lifts, in their written order in "Jesse Lumarie." Use the first occurrence
# of repeated letters as the alphabet master; the heading keeps both originals.
SIGNATURE_LETTERS = "JJeee" + "ss" + "eee" + "Lum" + "aa" + "rr" + "ii" + "eee" + "."
SIGNATURE_SCALE = 8.35  # 790 SVG units across the signature's 6.594 em measure.

# Companion strokes. The slight rise of a bar, asymmetric bowls, open counters
# and the small-cap lowercase follow the handwriting in the signature.
STROKES = {
    "B": "M8 64Q5 41 7 10C24 3 43 6 42 18Q42 28 12 37C33 28 53 32 52 44C51 54 35 65 9 64",
    "C": "M48 13C43 2 30 7 19 19C7 32 1 47 11 55Q21 64 47 64",
    "D": "M8 9Q11 35 8 64C26 61 53 51 55 38C55 24 39 13 8 9",
    "F": "M8 64Q7 37 8 12Q30 10 50 7M9 38Q23 36 40 34",
    "G": "M48 11C38 2 23 14 14 28C4 44 6 57 21 62Q36 68 44 50M32 41Q39 43 46 42Q48 53 53 63",
    "H": "M10 8Q11 35 6 64M9 38Q30 33 51 36M54 6Q51 30 52 64",
    "I": "M6 12Q29 8 44 5M27 9Q29 32 24 61M7 64Q28 61 48 62",
    "j": "M41 9C41 26 48 52 43 60Q37 69 14 54",
    "K": "M10 7C11 30 11 47 6 65M12 40Q29 31 46 13M19 35Q39 43 54 61",
    "N": "M6 64Q7 38 9 13Q28 29 47 52Q49 27 44 6",
    "O": "M32 9C19 5 8 20 6 37C3 57 15 66 30 64C45 62 53 47 49 27Q46 7 33 9",
    "P": "M9 65C9 48 6 28 10 11C27 3 47 8 47 21C48 34 33 42 11 44",
    "Q": "M30 10C19 5 7 18 6 38C3 55 14 65 29 63C46 62 54 47 48 26Q44 7 30 10M32 47Q41 61 55 69",
    "T": "M4 16Q30 9 58 7M31 12C30 26 33 49 37 65",
    "U": "M8 9C6 29 5 55 15 61C34 73 49 42 50 9",
    "V": "M5 9Q15 36 31 64Q41 41 56 11",
    "W": "M4 8Q13 39 21 64Q28 45 35 32Q43 51 50 62Q61 38 66 6",
    "X": "M5 11Q27 40 52 61M51 8Q30 32 9 64",
    "Y": "M5 11Q23 29 37 40M53 7Q38 34 22 63",
    "Z": "M7 12Q31 6 54 9Q37 32 8 63Q31 61 56 61M18 38Q33 36 47 36",
    "0": "M29 9C15 6 6 23 6 43C6 62 19 70 34 59C48 47 49 20 37 11Q33 8 29 9M36 13Q28 33 15 58",
    "1": "M12 15Q15 10 17 7Q18 31 19 64",
    "2": "M6 19C15 6 30 1 39 13C51 28 26 49 8 62Q28 58 49 62",
    "3": "M6 15C16 5 35 6 44 11Q45 25 26 36C45 34 51 50 38 57Q25 65 9 64",
    "4": "M10 8Q7 24 8 37Q26 39 46 35M41 7Q42 34 48 64",
    "5": "M45 7Q28 14 9 13Q8 25 11 36C33 24 49 36 44 51Q39 63 12 64",
    "6": "M36 7C17 17 6 38 8 52C12 69 33 67 42 54C50 39 38 31 24 39Q13 45 11 54",
    "7": "M5 12Q29 9 53 9Q37 34 25 64M10 38Q31 36 48 36",
    "8": "M30 8C15 6 7 15 12 25C18 37 45 43 46 54C46 66 20 69 13 56C5 42 34 30 40 21Q47 8 30 8",
    "9": "M40 15C33 3 16 11 9 25C3 40 18 48 33 37Q40 31 41 20Q41 46 48 63",
}

# Punctuation uses the alphabet's design scale and baseline (y=65). Its normal
# advance centers the strokes horizontally. Dashes extend with their own widths.
MARKS = {
    "!": "M13 6Q12 21 14 43M14 60l.4 1.5",
    '"': "M8 7l-1 13M25 6l-2 13", "#": "M21 7L11 62M46 5L35 62M5 29L55 25M3 44L52 41",
    "$": "M43 18C23 7 5 21 13 31C19 38 41 31 43 44Q46 61 9 55M31 4L22 68",
    "%": "M45 7L10 63M16 10C5 8 2 26 12 27C22 27 25 10 16 10ZM45 43C33 42 31 60 42 61C53 62 55 44 45 43Z",
    "&": "M51 62C32 48 6 22 17 11C27 1 44 13 34 25C23 38 1 43 10 57C20 71 45 58 52 40",
    "'": "M11 7q.5 8-4 14", "(": "M25 2C9 19 6 47 20 68", ")": "M12 3C29 19 30 46 12 68",
    "*": "M22 5l1 28M8 14l28 9M34 11L10 29", "+": "M25 22l-.5 34M7 40l37-3",
    ",": "M13 58q1 10-6 17", "-": "M6 40Q22 37 39 36", "/": "M42 3Q27 33 7 66",
    ":": "M14 25l.6 1.7M14 58l.5 1.7", ";": "M14 25l.6 1.7M14 58q0 9-6 16",
    "<": "M40 17L8 38Q21 48 40 58", "=": "M7 31l38-3M6 47l39-2", ">": "M8 17L40 38L8 58",
    "?": "M5 20C14 3 40 4 44 17C49 30 23 36 24 47M23 61l.6 1",
    "@": "M41 29C30 17 16 38 24 46Q34 53 41 32C34 52 52 53 57 38C67 7 36 -1 17 11C-7 27 0 63 25 67Q41 69 51 60",
    "[": "M28 6L9 8L8 65L27 63", "\\": "M7 4L43 66", "]": "M7 7L26 5L28 63L9 65",
    "^": "M6 28l16-20 17 18", "_": "M6 67Q32 64 56 65", "`": "M7 6l9 10",
    "{": "M26 6C9 5 19 24 8 33C21 40 8 62 26 65", "|": "M12 4l-1 64", "}": "M7 6C26 6 13 24 26 33C13 40 26 62 8 66",
    "~": "M5 38q10-13 21-3t21-3", "°": "M16 7C8 4 4 12 6 20C10 29 22 24 22 16Q22 9 16 7Z",
    "·": "M12 37l1 1.5", "‘": "M15 6q-8 7-8 14", "’": "M12 6q1 8-6 15",
}


def signature_paths(html):
    group = re.search(r'<g id="signature-strokes">.*?</g>', html, re.S).group()
    paths = ElementTree.fromstring(group).findall("path")
    letters = {}
    for ch, path in zip(SIGNATURE_LETTERS, paths, strict=True):
        letters.setdefault(ch, []).append(path.attrib["d"])
    # The three e's and the two s's are separate handwritten occurrences.
    letters["e"] = letters["e"][:3]
    letters["s"] = letters["s"][:1]
    return {ch: " ".join(strokes) for ch, strokes in letters.items()}


def draw(centerline, width, glyph, old_bounds=None):
    path = pathops.Path()
    parse_path(centerline, path.getPen())
    left, top, right, bottom = path.bounds
    if glyph in SIGNATURE_LETTERS:
        # Same width/height, baseline and pen angles as the approved signature.
        sx = sy = SIGNATURE_SCALE
        baseline = 120 * sy
    elif old_bounds:
        # Fit the companion letters to Jesse's existing writing rhythm, with a
        # fixed nib width after fitting so a narrow digit has the same ink as an M.
        x_min, y_min, x_max, y_max = old_bounds
        sx = max(2, (x_max - x_min - 80) / (right - left))
        sy = max(2, (y_max - y_min - 73) / (bottom - top))
        baseline = y_min + 36 + sy * bottom
    else:
        sx = sy = 9.5
        if glyph in "-–—−_":
            sx = (width - 100) / (right - left)
        baseline = 65 * sy
    center = path.transform(sx, 0, 0, -sy, (width - sx * (right + left)) / 2, baseline)
    # Keep the open contours too, so the entrance can retrace this exact glyph.
    strokes = []
    for contour in center.transform(1, 0, 0, -1, 0, 0).contours:
        pen = SVGPathPen(None, ntos=lambda n: str(round(n)))
        contour.draw(pen)
        strokes.append(pen.getCommands())
    # Individual strokes become one clean silhouette. The pane's ink filter
    # supplies directional translucency using this same live text outline.
    center.stroke(78, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
    center.convertConicsToQuads(.4)
    center.simplify()
    pen = T2CharStringPen(width, None)
    center.draw(pen)
    return pen.getCharString(), round(center.bounds[0]), strokes


def main():
    original = TTFont(SITE / "fonts/MessySharpie.woff2")
    original_chars = original.getBestCmap()
    original_outlines = original.getGlyphSet()
    signature = signature_paths((SITE / "glass/index.html").read_text())
    body = STROKES | signature
    marks = MARKS | {ch: MARKS["-"] for ch in "–—−"}
    chars = dict(original_chars)
    for ch in "°·‘’−\u00a0\u202f":
        chars[ord(ch)] = agl.UV2AGL.get(ord(ch), f"uni{ord(ch):04X}")

    metrics, outlines, alphabet = {}, {}, {}
    for code, name in chars.items():
        ch = chr(code)
        width = original["hmtx"][name][0] if code in original_chars else {
            "°": 320, "·": 250, "‘": 235, "’": 235, "−": 525, "\u00a0": 320, "\u202f": 180,
        }[ch]
        if ch.isspace():
            outlines[name], metrics[name] = T2CharStringPen(width, None).getCharString(), (width, 0)
            continue
        bounds = None
        if ch in signature:
            master = signature[ch]
        elif ch.isalnum():
            # Capitals E/S/A/R/M and the lowercase l use the signature master
            # at the natural size of that instance. I, U and j have their own form.
            master = body[ch if ch in body else ch.swapcase()]
            pen = BoundsPen(original_outlines)
            original_outlines[name].draw(pen)
            bounds = pen.bounds
        else:
            master = marks[ch]
        outlines[name], bearing, strokes = draw(master, width, ch, bounds)
        alphabet[ch] = [width, *strokes]
        metrics[name] = (width, bearing)

    outlines[".notdef"] = T2CharStringPen(500, None).getCharString()
    metrics[".notdef"] = (500, 0)
    font = FontBuilder(original["head"].unitsPerEm, isTTF=False)
    font.setupGlyphOrder([".notdef", *dict.fromkeys(chars.values())])
    font.setupCharacterMap(chars)
    font.setupCFF("WindowHand-Regular", {"FullName": "Window Hand Regular", "FamilyName": "Window Hand", "Weight": "Regular"}, outlines, {})
    font.setupHorizontalMetrics(metrics)
    font.setupHorizontalHeader(**{k: getattr(original["hhea"], k) for k in ("ascent", "descent", "lineGap")})
    font.setupNameTable({
        "familyName": "Window Hand", "styleName": "Regular", "fullName": "Window Hand Regular",
        "psName": "WindowHand-Regular", "uniqueFontIdentifier": "1.002;WindowHand-Regular",
        "version": "Version 1.002",
        "copyright": 'Copyright 2026 Jesse Lumarie, with Reserved Font Name "MessySharpie".',
        "licenseDescription": (SITE / "fonts/MessySharpie-OFL.txt").read_text(),
    })
    font.setupOS2(**{k: getattr(original["OS/2"], k) for k in (
        "sTypoAscender", "sTypoDescender", "sTypoLineGap", "usWinAscent", "usWinDescent", "sxHeight", "sCapHeight", "fsSelection",
    )})
    font.setupPost()
    font.font["head"].fontRevision = 1.002
    font.font["head"].created = font.font["head"].modified = original["head"].created
    font.font.recalcTimestamp = False
    font.font.flavor = "woff2"
    font.font.save(SITE / "glass/window-hand.woff2")
    rows = [f"  {json.dumps(ch)}:{json.dumps(data, separators=(',', ':'))}" for ch, data in alphabet.items()]
    (SITE / "glass/pen-alphabet.js").write_text(
        "// Generated by scripts/build_window_hand.py. Advance and pen lifts in 1000 units per em.\n"
        + "window.GlassPenAlphabet = {\n" + ",\n".join(rows) + "\n};\n"
    )


if __name__ == "__main__":
    main()
