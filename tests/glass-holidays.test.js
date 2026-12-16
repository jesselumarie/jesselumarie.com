const {test} = require('node:test');
const assert = require('node:assert/strict');
const { sighting } = require('../landing_page/glass/holidays.js');

test('only Halloween and the two days of Christmas have sightings', () => {
  assert.equal(sighting(10, 31, 'day'), 'witch');
  assert.equal(sighting(10, 31, 'dusk'), null);
  assert.equal(sighting(10, 31, 'dusk', true), 'witch');
  assert.equal(sighting(10, 31, 'night'), 'visitor');
  assert.equal(sighting(11, 1, 'night'), null);
  assert.equal(sighting(12, 23, 'night'), null);
  assert.equal(sighting(12, 24, 'night'), 'sleigh');
  assert.equal(sighting(12, 25, 'day'), 'sleigh');
  assert.equal(sighting(12, 26, 'day'), null);
});

test('a sighting follows the Boulder clock, the light switch and the notepad', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({timezoneId: 'Asia/Tokyo', reducedMotion: 'no-preference'});
  const assets = [];
  page.on('request', r => {
    if (/\/(witch|sleigh|visitor)\.webp/.test(r.url())) assets.push(r.url());
  });
  await page.route('https://api.open-meteo.com/**', r => r.abort());
  await page.addInitScript(() => localStorage.setItem('jl-glass-room-light', '{"level":25,"mode":"off"}'));
  // November 1 in Tokyo, still Halloween evening in Boulder.
  await page.clock.setFixedTime(new Date('2026-11-01T04:30:00Z'));
  await page.goto(new URL('/glass/?weather=0', process.env.GLASS_TEST_URL).href);
  const reflection = page.locator('.glass-surface.visitor');
  const toggle = () => page.locator('#room-switch').click();
  assert.equal(await page.locator('#preview-date').inputValue(), '2026-10-31');
  await toggle();
  assert.equal(await reflection.count(), 0);
  await toggle();
  await reflection.waitFor({timeout: 5000});
  const light = () => reflection.evaluate(el => Number(getComputedStyle(el, '::before').opacity));
  await reflection.evaluate(el => {
    const fade = el.getAnimations({subtree: true}).find(a => a.animationName === 'dark-adaptation');
    fade.pause();
    fade.currentTime = 3000;
  });
  const dim = await light();
  // Same night and time, full Moon in 2020. Clouds should attenuate the return.
  await page.locator('#preview-date').evaluate(el => { el.value = '2020-10-31'; el.dispatchEvent(new Event('change')); });
  const moonlit = await light();
  assert.ok(dim > 0 && moonlit > dim * 2);
  await page.locator('#preview-weather').evaluate(el => { el.value = '3'; el.dispatchEvent(new Event('change')); });
  assert.ok(await light() < moonlit / 2);
  await toggle();
  assert.equal(await reflection.count(), 0);

  await page.locator('#preview-time').evaluate(el => { el.value = 720; el.dispatchEvent(new Event('input')); });
  await page.locator('.scenery .witch').waitFor({timeout: 8000});
  await page.locator('#reset-live').evaluate(el => el.click());
  assert.equal(await page.locator('.witch').count(), 0);
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto(new URL('/glass/?holiday=santa', process.env.GLASS_TEST_URL).href);
  assert.equal(await page.locator('#preview-date').inputValue(), '2026-12-24');
  assert.ok(!assets.some(url => url.endsWith('/sleigh.webp')));
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await page.locator('.scenery .sleigh').waitFor({timeout: 8000});
});

test('notepad previews play on demand, replay and respect the saved lamp', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 390, height: 730}, hasTouch: true});
  page.setDefaultTimeout(3500);
  await page.route('https://api.open-meteo.com/**', r => r.abort());
  await page.clock.setFixedTime(new Date('2026-12-16T19:00:00Z'));
  const saved = '{"level":45,"mode":"on"}';
  await page.addInitScript(value => localStorage.setItem('jl-glass-room-light', value), saved);
  await page.goto(new URL('/glass/', process.env.GLASS_TEST_URL).href);
  const pad = page.locator('#sky-debug');
  const open = () => pad.locator('summary').tap();
  async function preview(name) {
    await open();
    await pad.getByRole('button', {name}).tap();
    assert.equal(await pad.getAttribute('open'), null);
  }

  await preview(/witch/i);
  const first = await page.waitForSelector('.scenery .witch');
  await preview(/witch/i);
  await page.waitForSelector('.scenery .witch');
  assert.equal(await first.evaluate(el => el.isConnected), false);
  await preview(/visitor/i);
  await page.waitForSelector('.glass-surface.visitor');
  assert.equal(await page.locator('.witch').count(), 0);
  assert.equal(await page.locator('#preview-date').inputValue(), '2020-10-31');
  assert.equal(await page.locator('#room-pull').getAttribute('aria-checked'), 'false');
  await preview(/santa/i);
  await page.waitForSelector('.scenery .sleigh');
  assert.equal(await page.locator('.visitor').count(), 0);
  assert.equal(await page.locator('#room-pull').getAttribute('aria-checked'), 'true');
  assert.equal(await page.evaluate(() => localStorage.getItem('jl-glass-room-light')), saved);
  await open();
  await pad.locator('#reset-live').tap();
  assert.equal(await page.locator('.sleigh').count(), 0);
  assert.equal(await page.locator('html').getAttribute('data-preview'), 'false');
});

test('a notepad date previews distant flights and the seated figure at the chosen time', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 390, height: 745}, reducedMotion: 'reduce'});
  page.setDefaultTimeout(2500);
  await page.route('https://api.open-meteo.com/**', r => r.abort());
  await page.clock.setFixedTime(new Date('2026-12-16T19:00:00Z'));
  await page.goto(new URL('/glass/?weather=2', process.env.GLASS_TEST_URL).href);
  await page.locator('.sill-notepad').click();
  const date = page.locator('#preview-date');
  const flight = async (who, fraction) => {
    const actor = await page.waitForSelector('.scenery .' + who);
    const pane = await page.locator('.scenery').boundingBox();
    const box = await actor.boundingBox();
    assert.ok(box.width < fraction * pane.width, who + ' should be distant');
    assert.ok(box.y > pane.y + pane.height * .45, 'flight crosses the lower sky');
  };
  await date.fill('2026-10-31');
  await flight('witch', .17);
  await page.locator('#preview-time').evaluate(el => { el.value = 1320; el.dispatchEvent(new Event('input')); });
  await page.waitForSelector('.glass-surface.visitor');
  assert.equal(await page.locator('#room-pull').getAttribute('aria-checked'), 'false');
  await date.fill('2026-12-25');
  await flight('sleigh', .34);
  assert.equal(await page.locator('#room-pull').getAttribute('aria-checked'), 'true');
  assert.equal(await page.locator('#preview-weather').inputValue(), '2');
  assert.equal(await page.locator('#preview-time').inputValue(), '1320');
  await date.fill('2026-12-26');
  assert.equal(await page.locator('.visitor, .witch, .sleigh').count(), 0);
});
