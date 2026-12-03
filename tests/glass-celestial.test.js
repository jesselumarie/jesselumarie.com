const assert = require('node:assert/strict');
const test = require('node:test');
const sky = require('../landing_page/glass/celestial.js');
const { longitude } = require('../landing_page/glass/daylight.js');
const { ridgeProjector } = require('../landing_page/glass/camera.js');

function near(value, reference, tolerance) {
  assert.ok(Math.abs(value - reference) < tolerance, `${value} vs. ${reference} (±${tolerance})`);
}

// JPL Horizons observer ephemeris, 10 / 301, coord@399, airless AZ/EL,
// illuminated percentage and angular diameter, sampled at the nearby
// neighborhood reference (39.98 N, 105.25 W, 1625 m).
test('the afternoon Sun follows the JPL trajectory into the southwest horizon', () => {
  const high = sky.sunPosition(Date.parse('2026-12-03T19:00:00Z'));
  near(high.azimuth, 182.382889, 0.04);
  near(high.geometricElevation, 27.804690, 0.04);
  near(high.radius * 2 * 206264.806, 1946.205, 3);
  const low = sky.sunPosition(Date.parse('2026-12-03T23:20:00Z'));
  near(low.geometricElevation, 1.801297, 0.04);
  assert.ok(low.elevation > low.geometricElevation);
});

test('the March sunset crosses the photographed Flatirons between 6:19 and 6:20 PM in Boulder', () => {
  const project = ridgeProjector({ left: 0, top: 0, width: 2000, height: 367 });
  function clearanceInRadii(time) {
    const sun = sky.sunPosition(Date.parse('2026-03-24T' + time + ':00Z'));
    const point = project(sun.azimuth, sun.elevation);
    return (project.skylineY(point.x) - point.y) / (point.scale * sun.radius);
  }
  assert.ok(clearanceInRadii('00:13') > 1);
  assert.ok(Math.abs(clearanceInRadii('00:19')) < 1);
  assert.ok(clearanceInRadii('00:20') < 0);
  assert.ok(clearanceInRadii('00:23') < -1);
});

test('a sunset preview finds a visible ridge crossing for the selected date and window', () => {
  const { previewDay, visibleSunset } = require('../landing_page/glass/weather.js');
  const day = date => previewDay(Date.parse(date + 'T18:00Z'));
  const desktop = ridgeProjector({ left: 0, top: 430, width: 1400, height: 256.9 });
  const phone = ridgeProjector({ left: -390, top: 560, width: 1100, height: 201.85 });
  const spring = day('2026-03-23');
  const visible = visibleSunset(spring, phone, 350, 750);
  assert.equal(visible.day.start, spring.start);
  near(visible.contact, 18 * 60 + 19, 1);
  const summer = day('2026-06-21');
  assert.equal(visibleSunset(summer, desktop, 1400, 680).day.start, summer.start);
  // The winter Sun enters the photo behind a tree, and the summer Sun sets
  // beyond the right side of the phone crop. The preview discloses another day.
  for (const [date, project, width, height] of [
    ['2026-12-03', desktop, 1400, 680], ['2026-06-21', phone, 350, 750],
  ]) {
    const selected = day(date);
    const replay = visibleSunset(selected, project, width, height);
    assert.notEqual(replay.day.start, selected.start);
    const sun = sky.sunPosition(replay.day.start + replay.contact * 60000);
    const p = project(sun.azimuth, sun.elevation);
    assert.ok(p.x > 0 && p.x < width && p.y > 0 && p.y < height);
    assert.ok(Math.abs(project.skylineY(p.x) - p.y) < p.scale * sun.radius / 5);
  }
});

test('in early December the Sun enters the west-facing photograph behind its foreground trees', () => {
  const project = ridgeProjector({ left: 0, top: 0, width: 2000, height: 367 });
  const offscreen = sky.sunPosition(Date.parse('2026-12-03T22:26Z'));
  assert.ok(project(offscreen.azimuth, offscreen.elevation).x < 0);
  const sun = sky.sunPosition(Date.parse('2026-12-03T22:29Z'));
  const point = project(sun.azimuth, sun.elevation);
  assert.ok(point.x > 0 && point.x < 10);
  assert.ok(point.y - point.scale * sun.radius > project.skylineY(point.x));
});

test('Moon parallax, illuminated area and size agree with the topocentric JPL ephemeris', () => {
  const { moon } = sky.positions(Date.parse('2026-12-03T19:00:00Z'));
  near(moon.azimuth, 245.257212, 0.04);
  near(moon.geometricElevation, 13.950057, 0.04);
  near(moon.illuminatedFraction, 0.2490331, 0.001);
  near(moon.radius * 2 * 206264.806, 1846.782, 2);
  const setting = sky.positions(Date.parse('2026-12-03T20:20:00Z')).moon;
  near(setting.geometricElevation, -0.397223, 0.04);
});

test('Greenwich rotation agrees with the Meeus reference sidereal time', () => {
  // Astronomical Algorithms, example 12.b, 1987 April 10 at 19:21 UT.
  const greenwich = (sky.localSidereal(Date.parse('1987-04-10T19:21:00Z')) * 180 / Math.PI - longitude + 360) % 360;
  near(greenwich, (8 + 34 / 60 + 57.09 / 3600) * 15, 0.0003);
});
