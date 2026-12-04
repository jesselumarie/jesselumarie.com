const assert = require('node:assert/strict');
const test = require('node:test');

test('the family timeline stays inside the Game Boy LCD and responds to the physical controls', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({reducedMotion: 'reduce'});
  const family = 'https://lumarie.family/';
  await page.route(family + '**', route => route.fulfill({contentType: 'text/html', body: 'Family timeline'}));
  await page.goto(new URL('/glass/', process.env.GLASS_TEST_URL).href);
  const pickup = page.locator('#sill-gameboy');
  assert.equal(await pickup.getAttribute('href'), family);
  await pickup.click();

  const face = page.locator('.gb-face');
  assert.equal(await face.count(), 1, 'the console uses the photographed DMG-01 shell');
  await face.evaluate(image => image.decode());
  const screen = page.locator('.gb-screen');
  for (const viewport of [{width: 1440, height: 900}, {width: 390, height: 844}, {width: 844, height: 390}]) {
    await page.setViewportSize(viewport);
    const shell = await face.boundingBox();
    assert.ok(shell.x >= 0 && shell.y >= 0 && shell.y + shell.height <= viewport.height);
    // Pixel landmarks include both ends of the tilted LCD in the 600 × 960 photo.
    const edges = [[160, 157, 0, 5], [400, 174, 0, 5], [140, 288, 5, 0],
      [418, 308, -5, 0], [160, 423, 0, -5], [400, 440, 0, -5]];
    for (const [x, y, dx, dy] of edges) {
      for (const direction of [1, -1]) {
        const point = {x: shell.x + shell.width * (x + direction * dx) / 600,
          y: shell.y + shell.height * (y + direction * dy) / 960};
        const hitsLCD = await screen.evaluate((lcd, {x, y}) => lcd.contains(document.elementFromPoint(x, y)), point);
        assert.equal(hitsLCD, direction === 1, 'LCD edge at ' + [x, y] + ' on ' + viewport.width + 'px viewport');
      }
    }
  }

  const link = page.locator('.gb-actions a');
  await page.getByRole('button', {name: 'Next year'}).click();
  assert.equal(await link.getAttribute('href'), family + '2017');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await link.getAttribute('href'), family + '2016');
  const colors = page.locator('.gb-select');
  await colors.click();
  assert.equal(await colors.getAttribute('aria-pressed'), 'true');
  for (const control of ['A: Enlarge screen', 'Start: Enlarge screen']) {
    await page.getByRole('button', {name: control}).click();
    assert.equal(await screen.locator('iframe').evaluate(frame => frame.inert), false);
    await page.getByRole('button', {name: 'Back to Game Boy'}).click();
  }
  await page.getByRole('button', {name: 'B: Put down'}).click();
  await page.waitForFunction(() => document.activeElement.id === 'sill-gameboy');
});
