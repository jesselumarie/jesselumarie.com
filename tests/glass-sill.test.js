const {test} = require('node:test');
const assert = require('node:assert/strict');

// Use the photographed lip as a fixed reference, including at the low afternoon
// sun angle where the old silhouette shadow crossed onto the face of the sill.
test('the afternoon book shadow rests on the top of the sill', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 1855, height: 970}, reducedMotion: 'reduce'});
  await page.goto(new URL('/glass/', process.env.GLASS_TEST_URL).href);
  const settings = page.locator('.sill-notepad');
  await settings.click();
  await page.locator('#preview-date').evaluate(input => {
    input.value = '2026-12-04';
    input.dispatchEvent(new Event('change'));
  });
  await page.locator('#preview-time').evaluate(input => {
    input.value = 14 * 60 + 12;
    input.dispatchEvent(new Event('input'));
  });
  await page.locator('#preview-weather').selectOption('1');
  await settings.click();
  await page.mouse.move(0, 0);
  const {x, width} = await page.locator('#sill-book').boundingBox();
  const sill = await page.locator('.window').evaluate(el => parseFloat(getComputedStyle(el).paddingBottom));
  const bottom = page.viewportSize().height;
  const capture = fraction => {
    const height = Math.floor(fraction * sill);
    return page.screenshot({clip: {x: Math.floor(x), y: bottom - height, width: Math.ceil(width) + 24, height}});
  };
  const face = await capture(.22);
  const surface = await capture(.65);
  await page.addStyleTag({content: '.sill-footprint {visibility:hidden}'});
  assert.deepEqual(await capture(.22), face, 'the vertical front face should receive no flat projection');
  assert.notDeepEqual(await capture(.65), surface, 'the book should cast a visible shadow at its base');
});
