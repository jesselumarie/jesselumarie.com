const assert = require('node:assert/strict');
const test = require('node:test');

test('the handmade Game Boy opens face-on and its physical controls operate the family timeline', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 390, height: 844}, reducedMotion: 'reduce'});
  const family = 'https://lumarie.family/';
  await page.route(family + '**', route => route.fulfill({contentType: 'text/html', body: 'Family timeline'}));
  await page.goto(new URL('/glass/', process.env.GLASS_TEST_URL).href);
  const pickup = page.locator('#sill-gameboy');
  assert.equal(await pickup.getAttribute('href'), family);
  await page.locator('#sill-moogle').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('#sill-camera').evaluate(el => el.matches(':focus-visible')), true);
  await page.keyboard.press('Tab');
  assert.equal(await pickup.evaluate(el => el.matches(':focus-visible')), true);
  const caseBox = await pickup.locator('.gb-sill-case').boundingBox();
  const pickupBox = await pickup.boundingBox();
  assert.ok(Math.abs(pickupBox.height - caseBox.height) < 2, 'the keyboard selection fits the visible case');
  const touchPoint = {x: caseBox.x + caseBox.width / 2, y: caseBox.y + caseBox.height - 42};
  assert.ok(await pickup.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), touchPoint),
    'the small prop still offers a larger touch target');
  // Compare the same patch of plastic at the low book angle. A flattened cap
  // can report a 3D transform while painting exactly the same pixels.
  const sillButton = pickup.locator('.gb-a');
  const sillCap = sillButton.locator('.gb-keycap');
  const clip = await sillButton.boundingBox();
  const raised = await page.screenshot({clip});
  await sillCap.evaluate(el => el.style.setProperty('--gb-rise', '0px'));
  assert.notDeepEqual(await page.screenshot({clip}), raised, 'the side of the raised cap is visible from the sill');
  await sillCap.evaluate(el => el.style.removeProperty('--gb-rise'));
  await page.keyboard.press('Enter');

  const dialog = page.getByRole('dialog', {name: /Game Boy/});
  const screen = dialog.locator('.gb-screen');
  assert.equal(await dialog.locator('.gb-shell img').count(), 0, 'the handheld is a constructed model');
  for (const viewport of [{width: 1440, height: 900}, {width: 390, height: 844}, {width: 844, height: 390}]) {
    await page.setViewportSize(viewport);
    const shell = await dialog.locator('.gb-shell').boundingBox();
    assert.ok(shell.x >= 0 && shell.y >= 0 && shell.y + shell.height <= viewport.height);
    const lcd = await screen.boundingBox();
    assert.ok(Math.abs(lcd.width / lcd.height - 160 / 144) < .025, 'the LCD keeps its native proportions');
    for (const [x, y] of [[.04, .04], [.96, .04], [.04, .96], [.96, .96]]) {
      const point = {x: lcd.x + x * lcd.width, y: lcd.y + y * lcd.height};
      assert.ok(await screen.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), point),
        'all four corners of the straight-on display must hit the LCD');
    }
  }

  const link = page.locator('.gb-actions a');
  const next = dialog.getByRole('button', {name: 'Next year'});
  await next.hover();
  await page.mouse.down();
  await screen.hover();
  await page.mouse.up();
  assert.equal(await link.getAttribute('href'), family + '2016', 'dragging off the D-pad cancels the press');
  await next.click();
  assert.equal(await link.getAttribute('href'), family + '2017');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await link.getAttribute('href'), family + '2016');
  const colors = dialog.getByRole('button', {name: 'Show original colors'});
  await colors.click();
  assert.equal(await colors.getAttribute('aria-pressed'), 'true');
  for (const control of ['A: Enlarge screen', 'Start: Enlarge screen']) {
    const button = dialog.getByRole('button', {name: control});
    const cap = button.locator('.gb-keycap');
    const depth = el => {
      const style = getComputedStyle(el);
      const matrix = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
      return matrix.m43 + (parseFloat(style.translate.split(' ')[2]) || 0);
    };
    await button.hover();
    const atRest = await cap.evaluate(depth);
    await page.mouse.down();
    const depressed = await cap.evaluate(depth);
    assert.ok(atRest > depressed && depressed >= 0, 'the raised button travels toward its housing');
    await page.mouse.up();
    assert.equal(await screen.locator('iframe').evaluate(frame => frame.inert), false);
    const shell = await dialog.locator('.gb-shell').boundingBox();
    const display = await screen.boundingBox();
    assert.ok(display.width > .9 * shell.width && display.height > .9 * shell.height);
    await page.getByRole('button', {name: 'Back to Game Boy'}).click();
  }
  await page.getByRole('button', {name: 'B: Put down'}).click();
  await page.waitForFunction(() => document.activeElement.id === 'sill-gameboy');
});

test('the Game Boy rises from Howdy and replaces its contact shadow only on landing', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 1280, height: 800}, reducedMotion: 'no-preference'});
  await page.route('https://lumarie.family/**', route => route.fulfill({body: 'Family timeline'}));
  await page.goto(new URL('/glass/?weather=0', process.env.GLASS_TEST_URL).href);
  const where = await page.evaluate(() => {
    const game = document.getElementById('sill-gameboy');
    const face = game.querySelector('.gb-model').getBoundingClientRect();
    game.click();
    const shell = document.querySelector('.gb-shell');
    for (const animation of shell.getAnimations()) {
      animation.pause();
      animation.currentTime = 0;
    }
    const held = shell.querySelector('.gb-model').getBoundingClientRect();
    return [held.x - face.x, held.y - face.y, held.width - face.width];
  });
  assert.ok(where.every(delta => Math.abs(delta) < 2), 'the held face starts at the resting pose');
  await page.evaluate(() => document.querySelector('.gb-shell').getAnimations().forEach(a => a.finish()));
  await page.locator('.gb-actions [data-close]').click();
  assert.equal(await page.locator('#sill-gameboy .sill-footprint').isVisible(), false);
  await page.locator('.gb-dialog').waitFor({state: 'detached'});
  assert.equal(await page.locator('#sill-gameboy .sill-footprint').isVisible(), true);
  assert.equal(await page.locator('.gb-sill-case').evaluate(el => getComputedStyle(el).opacity), '1');
});
