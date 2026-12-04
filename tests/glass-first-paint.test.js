const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');

test('the deployed first frame includes its styling, ink, night reflection and sill objects', () => {
  const html = execFileSync('python3', ['-B', '-c', 'from scripts.build_glass_html import build; print(build())'], {
    cwd: path.join(__dirname, '..'), encoding: 'utf8',
  });
  assert.doesNotMatch(html, /data-inline|<link[^>]+rel="stylesheet"/);
  assert.match(html, /url\("data:font\/woff2;base64,/);
  for (const name of ['room-reflection.webp', 'room-reflection-portrait.webp', 'preview-marker.webp',
    'sill-notepad.webp', 'sill-eraser.webp', 'sill-moogle.webp', 'sill-book.webp']) {
    const exposure = readFileSync(path.join(__dirname, '../landing_page/glass', name)).toString('base64');
    assert.ok(html.includes('data:image/webp;base64,' + exposure), name + ' should be ready on first paint');
  }
  assert.match(html, /<span class="gb-model"/, 'the Game Boy should already be built on the sill');
  for (const [, url] of html.matchAll(/url\("([^"]+)"\)/g)) {
    assert.match(url, /^(data:|\/glass\/)/, 'CSS assets must also resolve from the slashless /glass URL');
  }
});
