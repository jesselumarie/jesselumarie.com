const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

test('the deployed first frame includes its styling, ink, night reflection and photographic previews', () => {
  const html = execFileSync('python3', ['-B', '-c', 'from scripts.build_glass_html import build; print(build())'], {
    cwd: path.join(__dirname, '..'), encoding: 'utf8',
  });
  assert.doesNotMatch(html, /data-inline|<link[^>]+rel="stylesheet"/);
  assert.match(html, /url\("data:font\/woff2;base64,/);
  assert.equal((html.match(/url\("data:image\/webp;base64,/g) || []).length, 4);
  for (const [, url] of html.matchAll(/url\("([^"]+)"\)/g)) {
    assert.match(url, /^(data:|\/glass\/)/, 'CSS assets must also resolve from the slashless /glass URL');
  }
});
