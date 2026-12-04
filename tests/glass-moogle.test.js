const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');

test('the seated Moogle links directly to Final Fantasy VII and identifies its destination', () => {
  const html = readFileSync(path.join(__dirname, '../landing_page/glass/index.html'), 'utf8');
  const link = html.match(/<a\b[^>]*\bid="sill-moogle"[^>]*>/)?.[0];
  assert.ok(link);
  assert.match(link, /href="\/ffvii\/"/);
  assert.match(link, /aria-label="[^"]*Final Fantasy VII[^"]*"/);
  assert.doesNotMatch(link, /title="[^"]*(?:pick up|drag|throw)[^"]*"/i);
});

test('the Moogle stays on the sill and opens Final Fantasy by click, tap and keyboard', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 900, height: 650}, hasTouch: true});
  const glass = new URL('/glass/', process.env.GLASS_TEST_URL).href;
  const destination = new URL('/ffvii/', glass).href;
  const link = page.getByRole('link', {name: /Moogle.*Final Fantasy VII/});

  await page.goto(glass);
  const rest = await link.boundingBox();
  const x = rest.x + rest.width / 2, y = rest.y + rest.height * .62;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 110, y - 80, {steps: 8});
  assert.deepEqual(await link.boundingBox(), rest);
  await page.mouse.up();

  for (const activation of ['click', 'tap', 'Enter']) {
    await page.goto(glass);
    if (activation === 'Enter') await link.press('Enter');
    else if (activation === 'tap') await link.tap();
    else await link.click();
    await page.waitForURL(destination);
  }
});
