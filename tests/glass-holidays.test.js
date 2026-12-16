const {test} = require('node:test');
const assert = require('node:assert/strict');
const { sighting } = require('../landing_page/glass/holidays.js');

test('only Halloween and the two days of Christmas have sightings', () => {
  assert.equal(sighting(10, 31, 'day'), 'witch');
  assert.equal(sighting(10, 31, 'dusk'), null);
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
