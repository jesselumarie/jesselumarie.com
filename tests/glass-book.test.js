const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const chapters = () => JSON.parse(read('landing_page/glass/book-content.json'));

test('the book preserves the text and order supplied by the publishing system', t => {
  const directory = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'glass-book-'));
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  const input = path.join(directory, 'blogindex.json');
  const output = path.join(directory, 'book.json');
  // Pelican may generate a short link post and derive its slug from the title.
  const articles = [
    {slug: 'a-link', title: 'A link', date: '2026-01-02', authors: ['Jesse'], url: '/blog/a-link.html', content: '<a href="https://example.com">Hi</a>'},
    {slug: 'a-note', title: 'A note', date: '2026-01-01', authors: ['Jesse'], url: '/blog/a-note.html', content: '<p id="note">Words &amp; pictures.</p>'}
  ];
  fs.writeFileSync(input, JSON.stringify({articles}));
  execFileSync('python3', ['scripts/build_glass_book.py', input, output], {cwd: root});
  const [about, ...pages] = JSON.parse(fs.readFileSync(output));
  assert.deepEqual(pages, articles);
  const source = read('landing_page/about/index.html');
  assert.equal(about.slug, 'about');
  assert.equal(about.title, /<h2>(.*?)<\/h2>/s.exec(source)[1]);
  const bio = /<p\b[^>]*class\s*=\s*["'][^"']*about-me[^"']*["'][^>]*>(.*?)<\/p>/s.exec(source)[1];
  assert.ok(about.content.includes(bio));
  const card = /<aside\b[^>]*id="elsewhere"[\s\S]*?<\/aside>/.exec(about.content)?.[0];
  assert.ok(card, 'About contains a deep-linkable business card');
  assert.match(card, /href="\/"/);
  for (const [, url] of source.matchAll(/<a href="([^"]+)" class='[^']*social-image/g)) {
    assert.ok(card.includes(url));
  }
});

// A production build can additionally check the local preview against the real
// Pelican output without reparsing Markdown or imposing metadata conventions on posts.
const canonical = process.env.GLASS_BLOG_INDEX || path.join(root, 'blog/output/blogindex.json');
if (fs.existsSync(canonical) && fs.existsSync(path.join(root, 'landing_page/glass/book-content.json'))) {
  test('the generated edition includes every complete published article', () => {
    const {articles} = JSON.parse(fs.readFileSync(canonical));
    const pages = chapters().slice(1);
    assert.deepEqual(pages.map(page => page.slug), articles.map(article => article.slug));
    pages.forEach((page, index) => {
      for (const key of ['title', 'date', 'authors', 'content', 'url']) assert.deepEqual(page[key], articles[index][key]);
    });
    const robot = pages.find(page => page.slug === 'on-writing-and-robots');
    if (robot) assert.equal(robot.inscription, articles.find(page => page.slug === robot.slug).summary);
  });
}

test('the compiled window includes an accessible closed book with its controls', () => {
  const html = execFileSync('python3', ['-c', 'from scripts.build_glass_html import build;print(build())'], {cwd: root, maxBuffer: 20e6}).toString();
  assert.match(html, /<dialog\b[^>]+id="glass-book"/);
  assert.match(html, /aria-label="Howdy\. by Jesse Lumarie"/);
  assert.match(html, /id="book-close"/);
  assert.match(html, /id="book-leaf"/);
  assert.doesNotMatch(html, /<!-- glass-book -->/);
});
