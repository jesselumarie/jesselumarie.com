"""Build the self-contained first frame for /glass. Pass the output HTML path."""

import base64
import re
import sys
from pathlib import Path
from urllib.parse import urljoin


SOURCE = Path(__file__).resolve().parents[1] / "landing_page" / "glass"
EMBED = {
    "window-hand.woff2": "font/woff2",
    "preview-frame.webp": "image/webp",
    "sill-marker.webp": "image/webp",
    "tip-cursor.png": "image/png",
    "wipe-cursor.png": "image/png",
    "sill-eraser.webp": "image/webp",
    "sill-notepad.webp": "image/webp",
    "sill-book.webp": "image/webp",
    "sill-moogle.webp": "image/webp",
    "instax-mini-12-off.webp": "image/webp",
    "instax-sq1-off.webp": "image/webp",
    "preview-ridge.webp": "image/webp",
    "room-reflection.webp": "image/webp",
    "room-reflection-portrait.webp": "image/webp",
}


def css_url(match):
    asset = match[1]
    if asset in EMBED:
        encoded = base64.b64encode((SOURCE / asset).read_bytes()).decode("ascii")
        return f'url("data:{EMBED[asset]};base64,{encoded}")'
    # The public window is reachable at both /glass and /glass/.
    return f'url("{urljoin("/glass/", asset)}")'


def stylesheet(match):
    css = (SOURCE / match[1]).read_text()
    return "<style>" + re.sub(r'url\("([^"]+)"\)', css_url, css) + "</style>"


def script(match):
    return "<script>" + (SOURCE / match[1]).read_text() + "</script>"


def build():
    html = (SOURCE / "index.html").read_text()
    html = html.replace("<!-- glass-book -->", (SOURCE / "book.html").read_text())
    html = re.sub(r'<link rel="stylesheet" href="/glass/([^"]+)" data-inline>', stylesheet, html)
    return re.sub(r'<script src="/glass/([^"]+)" data-inline></script>', script, html)


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(build())
