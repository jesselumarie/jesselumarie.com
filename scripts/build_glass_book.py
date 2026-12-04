"""Assemble the window book from the existing About page and Pelican's published index.

Called by make -C blog html to generate the edition for deployment and local previews.
"""

import json
import sys
from html import escape, unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
ABOUT = ROOT / "landing_page/about/index.html"
CARD_LOGOS = {
    "instagram": "insta_logo.png",
    "twitter": "twitter_logo_blue.png",
    "github": "github_logo.png",
    "linkedin": "linkedin_logo.png",
}


class About(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.source = source
        self.lines = source.splitlines(keepends=True)
        self.heading = ""
        self.portrait = ""
        self.paragraphs = []
        self.social = []
        self.start = None
        self.feed(source)

    def source_position(self):
        line, column = self.getpos()
        return sum(map(len, self.lines[:line - 1])) + column

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        classes = attrs.get("class", "").split()
        if (tag == "h2" and not self.heading) or (tag == "p" and "about-me" in classes):
            self.start = (tag, self.source_position() + len(self.get_starttag_text()))
        if tag == "img" and "jesseFace" in classes:
            self.portrait = urljoin("/about/", attrs["src"])
        if tag == "a" and "social-image" in classes:
            href = attrs["href"]
            domain = urlsplit(href).hostname.removeprefix("www.").split(".")[0]
            label = {"github": "GitHub", "linkedin": "LinkedIn"}.get(domain, domain.title())
            logo = f'<img src="/{CARD_LOGOS[domain]}" alt="" width="20" height="20">' if domain in CARD_LOGOS else ''
            self.social.append(f'<a href="{escape(href, quote=True)}">{logo}<span>{escape(label)}</span></a>')

    def handle_endtag(self, tag):
        if self.start and self.start[0] == tag:
            inner = self.source[self.start[1]:self.source_position()]
            if tag == "h2":
                self.heading = unescape(inner.strip())
            else:
                self.paragraphs.append(f"<p>{inner}</p>")
            self.start = None

    def chapter(self):
        if not all((self.heading, self.portrait, self.paragraphs, self.social)):
            raise ValueError("Could not read the complete canonical About page")
        photo = f'<img class="book-portrait" src="{escape(self.portrait)}" alt="Jesse Lumarie">'
        card = (
            '<aside class="book-card" id="elsewhere" aria-label="Jesse’s business card">'
            '<div class="book-card-stock">'
            '<div class="book-card-banner" aria-hidden="true"><img src="/images/banner-cloud.png" alt="" width="38" height="19"></div>'
            '<a class="book-card-name" href="/"><span class="book-card-roundel" aria-hidden="true">JL</span>'
            '<span>Jesse Lumarie<small>jesselumarie.com</small></span></a>'
            '<nav class="book-card-links" aria-label="Find Jesse elsewhere">' + "".join(self.social) + '</nav>'
            '</div></aside>'
        )
        return {"slug": "about", "title": self.heading, "url": "/about/",
                "content": photo + "".join(self.paragraphs) + card}


def build(index, destination):
    articles = json.loads(index.read_text())["articles"]
    chapters = [About(ABOUT.read_text()).chapter()]
    for article in articles:
        chapter = {key: article[key] for key in ("slug", "title", "date", "authors", "url", "content")}
        # These personal introductions live in Jesse's original post summaries.
        if chapter["slug"] in {"on-writing-and-robots", "introducing-autocap", "hello-world"} and article.get("summary"):
            chapter["inscription"] = article["summary"]
        chapters.append(chapter)
    destination.write_text(json.dumps(chapters, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    paths = [Path(arg) for arg in sys.argv[1:]]
    build(*(paths or [ROOT / "blog/output/blogindex.json", ROOT / "landing_page/glass/book-content.json"]))
