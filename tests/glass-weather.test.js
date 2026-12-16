const assert = require('node:assert/strict');
const test = require('node:test');
const { boulderLight, previewDay, weatherReading, clock } = require('../landing_page/glass/weather.js');

test('Boulder sunset light follows the seasons even when the visitor is elsewhere', () => {
  const cases = [
    ['2026-12-03T14:07:00Z', 'dawn'],
    ['2026-12-03T19:00:00Z', 'day'],
    ['2026-12-03T23:38:00Z', 'dusk'],
    ['2026-12-04T01:00:00Z', 'night'],
    ['2026-06-03T01:00:00Z', 'day'],
  ];
  for (const [instant, expected] of cases) {
    assert.equal(boulderLight(new Date(instant)).light, expected, instant);
  }
});

test('the Boulder clock follows daylight saving and standard time', () => {
  assert.equal(clock.format(new Date('2026-06-03T18:00:00Z')), '12:00 PM');
  const winter = new Date('2026-12-04T06:30:00Z');
  assert.equal(clock.format(winter), '11:30 PM');
});

test('Open-Meteo codes select the matching window effect and Fahrenheit report', () => {
  const now = Date.UTC(2026, 11, 3, 19);
  for (const [code, effect] of [[0, 'clear'], [2, 'cloudy'], [45, 'fog'], [51, 'rain'], [71, 'snow'], [95, 'storm']]) {
    const reading = weatherReading({ time: now / 1000, weather_code: code, temperature_2m: 32.8 }, now);
    assert.equal(reading.effect, effect);
    assert.equal(reading.code, code);
    assert.match(reading.report, /33°F/);
  }
});

test('expired and missing readings cannot create a weather effect or report', () => {
  const now = Date.UTC(2026, 11, 3, 19);
  const stale = { time: (now - 2 * 60 * 60 * 1000) / 1000, weather_code: 71, temperature_2m: 30 };
  assert.equal(weatherReading(stale, now), null);
  assert.equal(weatherReading(null, now), null);
  assert.equal(weatherReading({ ...stale, time: now / 1000, temperature_2m: null }, now), null);
});

test('solar weights fade continuously from a lit sky through sunset into darkness', () => {
  const noon = boulderLight(new Date('2026-12-03T19:00:00Z'));
  const evening = boulderLight(new Date('2026-12-03T23:00:00Z'));
  const dusk = boulderLight(new Date('2026-12-04T00:00:00Z'));
  const midnight = boulderLight(new Date('2026-12-04T07:00:00Z'));
  assert.equal(noon.twilight, 0);
  assert.ok(noon.sunHeight > evening.sunHeight);
  assert.ok(evening.twilight > 0 && evening.twilight < 1);
  assert.equal(evening.night, 0);
  assert.equal(evening.half, 'pm');
  assert.equal(dusk.twilight, 1);
  assert.ok(dusk.night > 0 && dusk.night < 1);
  assert.equal(midnight.night, 1);
  assert.equal(midnight.sunHeight, 0);
});

test('the western sky continues fading until the Sun is 18 degrees below the horizon', () => {
  const at = elevation => boulderLight(0, { azimuth: 250, geometricElevation: elevation });
  const depths = [0, -6, -10, -14, -18, -40].map(elevation => at(elevation).deepNight);
  assert.equal(depths[0], 0);
  assert.equal(depths[1], 0);
  assert.ok(depths[1] < depths[2] && depths[2] < depths[3] && depths[3] < depths[4]);
  assert.equal(depths[4], 1);
  assert.equal(depths[5], 1);
});

test('moonlight on the first frame and during playback follows lunar altitude and phase', () => {
  const { positions } = require('../landing_page/glass/celestial.js');
  for (const [date, bright] of [['2026-12-09', false], ['2026-12-24', true]]) {
    const instant = Date.parse(date + 'T07:00Z');
    const { sun, moon } = positions(instant);
    const first = boulderLight(instant);
    const playback = boulderLight(instant, sun, moon);
    assert.ok(bright ? playback.moonlight > .85 : playback.moonlight === 0);
    assert.ok(Math.abs(first.moonlight - playback.moonlight) < .01);
  }
});

test('the sky preview includes every real minute on Boulder clock-change days', () => {
  const cases = [
    ['2026-03-08T05:00:00Z', '2026-03-07T07:00:00Z', 1440],
    ['2026-03-08T07:30:00Z', '2026-03-08T07:00:00Z', 1380],
    ['2026-11-01T06:30:00Z', '2026-11-01T06:00:00Z', 1500],
  ];
  for (const [visit, midnight, length] of cases) {
    const day = previewDay(new Date(visit));
    assert.equal(day.start, Date.parse(midnight), visit);
    assert.equal(day.length, length);
    assert.equal(clock.format(day.start + (length - 1) * 60000), '11:59 PM');
  }
});

test('cloud speed follows the reported mph, with a gentle floor for calm or missing wind', () => {
  const { cloudRate } = require('../landing_page/glass/weather.js');
  assert.equal(cloudRate(16), 2 * cloudRate(8));
  assert.equal(cloudRate(0), cloudRate(3));
  assert.equal(cloudRate(undefined), cloudRate(3));
  assert.ok(cloudRate(3) > 0);
});

test('equal-height morning and afternoon sun illuminate opposite sides of the western view', () => {
  const lightAt = azimuth => boulderLight(null, { azimuth, geometricElevation: 15 });
  const morning = lightAt(105), afternoon = lightAt(255);
  assert.ok(morning.faceSun > 0.8);
  assert.equal(afternoon.faceSun, 0);
  assert.equal(morning.westGlow, 0);
  assert.ok(afternoon.westGlow > 0.6);
  assert.ok(morning.lowSun > 0 && morning.lowSun < 1);
  assert.equal(morning.lowSun, afternoon.lowSun);
});

test('ridge lighting varies with the seasonal sun, crosses noon smoothly and fades out at night', () => {
  const summer = boulderLight(Date.parse('2026-06-21T19:00Z'));
  const winter = boulderLight(Date.parse('2026-12-21T19:00Z'));
  assert.ok(summer.faceSun > winter.faceSun);
  assert.ok(summer.lowSun < winter.lowSun);
  const before = boulderLight(null, { azimuth: 179.99, geometricElevation: 50 });
  const after = boulderLight(null, { azimuth: 180.01, geometricElevation: 50 });
  const night = boulderLight(Date.parse('2026-03-23T06:00Z'));
  for (const key of ['faceSun', 'westGlow', 'lowSun']) {
    assert.ok(Math.abs(before[key] - after[key]) < 0.001, key);
    assert.equal(night[key], 0, key);
  }
});

test('fresh low, middle and high cover stay independent, including a measured zero', () => {
  const now = Date.UTC(2026, 11, 3, 19);
  const current = { time: now / 1000, temperature_2m: 42, weather_code: 3,
    cloud_cover_low: 0, cloud_cover_mid: 71, cloud_cover_high: 23 };
  assert.deepEqual(weatherReading(current, now).clouds, [0, .71, .23]);
  assert.deepEqual(weatherReading({ ...current, weather_code: 0 }, now).clouds, [0, 0, 0]);
  assert.equal(weatherReading(current, now + 60 * 60000), null);
});

test('a missing cloud level falls back to its weather preset without losing measured levels', () => {
  const now = Date.UTC(2026, 11, 3, 19);
  const old = { time: now / 1000, temperature_2m: 42, weather_code: 2 };
  const fallback = weatherReading(old, now).clouds;
  assert.deepEqual(weatherReading({ ...old, cloud_cover_low: 0, cloud_cover_mid: null,
    cloud_cover_high: 81 }, now).clouds, [0, fallback[1], .81]);
});

test('overcast softens direct sunlight even when the forecast places the whole deck aloft', () => {
  const { sunTransmission } = require('../landing_page/glass/weather.js');
  const highDeck = [0, 0, 1];
  assert.ok(sunTransmission(3, highDeck) <= .10);
  assert.ok(sunTransmission(3, [1, 1, 1]) < sunTransmission(3, highDeck));
  assert.equal(sunTransmission(2, highDeck), .70);
  assert.equal(sunTransmission(0, [0, 0, 0]), 1);
});

test('only fresh camera readings describe the snow on the ridge', () => {
  const { ridgeSnow } = require('../landing_page/glass/weather.js');
  const now = Date.parse('2026-12-10T03:00:00Z');
  const reading = { source: 'boulder-flatiron-cam', cover: 'patchy', observedAt: '2026-12-09T22:00:00Z' };
  for (const cover of ['bare', 'patchy', 'covered']) assert.equal(ridgeSnow({ ...reading, cover }, now), cover);
  assert.equal(ridgeSnow(undefined, now), null);
  assert.equal(ridgeSnow(reading, now + 27 * 3600000), null);
  assert.equal(ridgeSnow({ ...reading, cover: 'unsupported' }, now), null);
  assert.equal(ridgeSnow({ ...reading, observedAt: '2026-12-11' }, now), null);
});

test('weather and time previews keep the observed snow on the ground', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({reducedMotion: 'reduce'});
  await page.route('**/conditions/flatirons.json', route => route.fulfill({status: 404}), {times: 1});
  await page.goto(new URL('/glass/?weather=71', process.env.GLASS_TEST_URL).href);
  assert.ok(await page.isVisible('.falling-snow'));
  assert.equal(await page.getAttribute('html', 'data-ridge-snow'), 'unknown');

  await page.route('**/conditions/flatirons.json', route => route.fulfill({json: {
    source: 'boulder-flatiron-cam', observedAt: new Date().toISOString(), cover: 'patchy',
  }}));
  await page.goto(new URL('/glass/?debug', process.env.GLASS_TEST_URL).href);
  await page.waitForSelector('[data-ridge-snow="patchy"]');
  for (const [code, effect] of [['61', 'rain'], ['71', 'snow'], ['0', 'clear']]) {
    await page.selectOption('#preview-weather', code);
    assert.equal(await page.getAttribute('html', 'data-weather'), effect);
    assert.equal(await page.getAttribute('html', 'data-ridge-snow'), 'patchy', effect);
  }
  await page.selectOption('#preview-weather', 'live');
  await page.fill('#preview-date', '2026-03-23');
  assert.equal(await page.getAttribute('html', 'data-preview'), 'true');
  assert.equal(await page.getAttribute('html', 'data-ridge-snow'), 'patchy');
});
