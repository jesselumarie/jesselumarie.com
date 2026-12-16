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

test('the Game Boy rests on the cover and leaves the Howdy spine usable', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({hasTouch: true, reducedMotion: 'reduce'});
  await page.route('https://lumarie.family/**', route => route.fulfill({contentType: 'text/html', body: 'Family timeline'}));
  await page.goto(new URL('/glass/', process.env.GLASS_TEST_URL).href);

  for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) {
    await page.setViewportSize({width, height});
    const book = await page.locator('#sill-book .sill-footprint').boundingBox();
    const game = await page.locator('#sill-gameboy .sill-footprint').boundingBox();
    assert.ok(game.x > book.x && game.x + game.width < book.x + book.width,
      'the whole handheld base must fit on the cover at ' + width + 'px');
    const drop = book.y - game.y;
    assert.ok(drop > 0 && drop < book.width * .24, 'the cover supports the handheld above the spine');
    assert.ok(await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth));

    await page.touchscreen.tap(game.x + game.width / 2, game.y - game.width * .14);
    await page.locator('.gb-dialog[open]').waitFor();
    await page.locator('.gb-actions [data-close]').click();
    await page.touchscreen.tap(book.x + book.width * .50, book.y - book.width * .035);
    await page.locator('#glass-book[open]').waitFor();
    if (width === 390) {
      await page.waitForSelector('#glass-book[data-page="about"]');
      await page.evaluate(() => document.fonts.ready);
      const links = await page.locator('#glass-book .book-card-links').boundingBox();
      const paper = await page.locator('#book-leaf').boundingBox();
      assert.ok(links.y + links.height <= paper.y + paper.height, 'all contact links fit on the phone page');
    }
    await page.locator('#book-close').click();
    await page.locator('#glass-book').waitFor({state: 'hidden'});
    const notepad = page.locator('#sky-debug summary');
    await notepad.tap();
    assert.ok(await page.locator('#sky-debug').evaluate(el => el.open));
    await notepad.tap();
  }
});

test('ridge contact cuts direct sunlight on the sill before the sky goes dark', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
  await page.goto(new URL('/glass/?weather=0', process.env.GLASS_TEST_URL).href);
  await page.waitForSelector('.frame-ready.ridge-ready');
  await page.locator('#preview-date').evaluate(input => {
    input.value = '2026-03-23';
    input.dispatchEvent(new Event('change'));
  });
  // A bare patch of the horizontal ledge between the Moogle and the camera.
  async function sample(minute) {
    await page.locator('#preview-time').evaluate((input, m) => {
      input.value = 18 * 60 + m;
      input.dispatchEvent(new Event('input'));
    }, minute);
    const patch = await page.screenshot({clip: {x: 279, y: 853, width: 32, height: 8}});
    return page.evaluate(async bytes => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], {type: 'image/png'}));
      const ctx = new OffscreenCanvas(1, 1).getContext('2d');
      ctx.drawImage(bitmap, 0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data);
    }, [...patch]);
  }
  const lit = await sample(16), shaded = await sample(23);
  assert.ok(lit[0] - shaded[0] > 22, 'direct sunlight should visibly lift the sill');
  assert.ok(lit[0] - lit[2] > shaded[0] - shaded[2] + 20, 'the last direct light should be warmer than the skylight');
  assert.equal(await page.locator('html').evaluate(el => el.style.getPropertyValue('--night')), '0.0000');
});

test('a thumb can reach the marker below the two rear tools on small phones', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({hasTouch: true, reducedMotion: 'reduce'});
  await page.goto(new URL('/glass/', process.env.GLASS_TEST_URL).href);
  const pen = page.locator('#glass-pen');
  for (const [width, height] of [[320, 568], [390, 844]]) {
    await page.setViewportSize({width, height});
    const grip = await pen.locator('.sill-footprint').boundingBox();
    await page.touchscreen.tap(grip.x + grip.width / 2, height - 10);
    assert.equal(await pen.getAttribute('aria-pressed'), 'true');
    await page.locator('#glass-eraser').tap();
    assert.equal(await pen.getAttribute('aria-pressed'), 'false');
    await page.locator('#glass-eraser').tap();
    await page.locator('.sill-notepad').tap();
    assert.equal(await page.locator('#sky-debug').evaluate(el => el.open), true);
    await page.locator('.sill-notepad').tap();
  }
});

test('changing the light bearing moves the reflection on the resting LCD', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
  await page.goto(new URL('/glass/?weather=0', process.env.GLASS_TEST_URL).href);
  const screen = page.locator('.gb-sill-case .gb-screen');
  const bounds = await screen.boundingBox();
  const reflection = async x => {
    await page.locator('.window').evaluate((el, x) => {
      el.style.setProperty('--sill-beam', 1);
      el.style.setProperty('--direct-sun', 1);
      el.style.setProperty('--sill-shadow-x', x);
    }, x);
    return page.screenshot({clip: bounds});
  };
  assert.notDeepEqual(await reflection(-1), await reflection(1));
  assert.deepEqual(await screen.boundingBox(), bounds);
});

test('Howdy leaves the sill on pickup and returns on Back', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 1280, height: 800}, reducedMotion: 'no-preference'});
  await page.goto(new URL('/glass/?weather=0', process.env.GLASS_TEST_URL).href);
  const book = page.locator('#sill-book'), reader = page.locator('#glass-book');
  const game = page.locator('#sill-gameboy');
  const height = (await game.boundingBox()).y;
  await book.click({position: {x: 24, y: 40}});
  await reader.waitFor();
  assert.equal(await book.isVisible(), false, 'no copy or shadow on the sill');
  await page.waitForSelector('#glass-book[data-page="about"]:not([data-carry])');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'book-title');
  await page.waitForFunction(y => document.getElementById('sill-gameboy').getBoundingClientRect().y > y + 30, height);
  await page.goBack();
  await page.waitForSelector('#glass-book[open][data-carry="down"]', {state: 'attached'});
  await reader.waitFor({state: 'hidden'});
  assert.equal(await book.isVisible(), true);
  assert.equal(await book.evaluate(el => document.activeElement === el), true);
  await page.waitForFunction(y => Math.abs(document.getElementById('sill-gameboy').getBoundingClientRect().y - y) < 1, height);
});
