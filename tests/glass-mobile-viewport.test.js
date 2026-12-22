const assert = require('node:assert/strict');
const test = require('node:test');

test('the window fits mobile chrome without scrolling, while the notepad can scroll', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const { chromium, devices } = require('playwright');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({...devices['iPhone 14'], viewport: {width: 393, height: 732}, reducedMotion: 'reduce'});
  await page.goto(new URL('/glass/?weather=2', process.env.GLASS_TEST_URL).href);
  const cdp = await page.context().newCDPSession(page);
  for (const viewport of [{width: 393, height: 732}, {width: 393, height: 640}, {width: 320, height: 568}, {width: 844, height: 390}]) {
    await page.setViewportSize(viewport);
    const check = () => page.evaluate(() => {
      const b = document.querySelector('.window').getBoundingClientRect();
      return {top: b.top, bottom: b.bottom, width: b.width, height: innerHeight,
        scrollHeight: document.scrollingElement.scrollHeight, scrollWidth: document.scrollingElement.scrollWidth,
        x: scrollX, y: scrollY};
    });
    const initial = await check();
    // A browser-level swipe, not a synthetic DOM event.
    const x = Math.round(viewport.width * .5), y = Math.round(viewport.height * .7);
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y: y - 180}]});
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    const end = await check();
    assert.deepEqual(end, initial);
    assert.equal(end.top, 0);
    assert.ok(Math.abs(end.bottom - end.height) <= 1);
    assert.ok(end.scrollHeight <= end.height && end.scrollWidth <= viewport.width);
    assert.equal(end.x, 0);
    assert.equal(end.y, 0);
  }
  await page.setViewportSize({width: 393, height: 640});
  await page.locator('#sky-debug summary').tap();
  const panel = page.locator('.sky-controls');
  assert.ok(await panel.isVisible());
  assert.ok(await panel.evaluate(el => {
    if (el.scrollHeight <= el.clientHeight) return false;
    el.scrollTop = 80;
    return el.scrollTop > 0;
  }), 'notepad contents remain independently scrollable');
  assert.equal(await page.evaluate(() => scrollY), 0);
});

test('cloud fallback tiles retain their photo aspect and the shader still renders at phone and desktop sizes', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 393, height: 732}, reducedMotion: 'reduce'});
  await page.goto(new URL('/glass/?weather=2', process.env.GLASS_TEST_URL).href);
  await page.waitForSelector('.lit-clouds .landscape');
  for (const viewport of [{width: 393, height: 732}, {width: 1440, height: 900}, {width: 844, height: 390}]) {
    await page.setViewportSize(viewport);
    const {sizes, pane, canvas} = await page.evaluate(() => {
      const sky = document.querySelector('.scenery-clouds');
      const middle = sky.querySelector('.cloud-middle');
      const canvas = document.querySelector('.landscape');
      const styles = [getComputedStyle(sky, '::before'), getComputedStyle(middle), getComputedStyle(sky, '::after')];
      return {sizes: styles.map(s => s.backgroundSize), pane: canvas.getBoundingClientRect().toJSON(),
        canvas: {width: canvas.width, height: canvas.height}};
    });
    assert.ok(sizes.every(s => s.endsWith(' auto')), 'CSS must scale both axes in proportion');
    assert.ok(pane.width > 0 && pane.height > 0 && canvas.width > 0 && canvas.height > 0);
  }
  // Real WebGL failure must reveal the same proportion-preserving photo layers.
  await page.locator('.landscape').evaluate(canvas => canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await page.locator('.scenery-clouds').waitFor({state: 'visible'});
});
