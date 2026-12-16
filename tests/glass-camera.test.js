const assert = require('node:assert/strict');
const test = require('node:test');
const { ridgeProjector, sillRay } = require('../landing_page/glass/camera.js');

test('sill shadows fall away from a source above the ridge and lengthen in low light', () => {
  const left = sillRay(245, 30), right = sillRay(285, 30);
  assert.ok(left.x > 0 && right.x < 0 && left.y > 0 && right.y > 0);
  assert.ok(left.strength > .9 && right.strength > .9);
  assert.ok(sillRay(265, 15).y > sillRay(265, 55).y);
  assert.equal(sillRay(265, 2).strength, 0, 'the local ridge blocks the beam');
  assert.equal(sillRay(85, 30).strength, 0, 'morning sun is behind the west window');
});

test('terrain bearings land on the photographed skyline at desktop and phone crops', () => {
  for (const rect of [
    { left: 0, top: 560, width: 1440, height: 264 },
    { left: -390, top: 548, width: 1100, height: 202 },
  ]) {
    const project = ridgeProjector(rect);
    for (const [bearing, elevation, column, row] of samples) {
      const point = project(bearing, elevation);
      assert.ok(Math.abs(point.x - (rect.left + column / 900 * rect.width)) < 3);
      assert.ok(Math.abs(point.y - (rect.top + (row - 256) / 165 * rect.height)) < 4);
    }
    assert.equal(project(85, 10), null);
  }
});

test('the projected skyline follows the photographed alpha edge across responsive crops', () => {
  // First half-opaque row at these columns in the original 2000 × 367 ridge.
  const edge = [[0, 71], [98, 60], [360, 52], [877, 153], [1128, 120], [1719, 183], [1999, 215]];
  for (const rect of [
    { left: 0, top: 560, width: 1440, height: 264 },
    { left: -390, top: 548, width: 1100, height: 202 },
  ]) {
    const project = ridgeProjector(rect);
    for (const [column, row] of edge) {
      const x = rect.left + (column + .5) / 2000 * rect.width;
      const expected = rect.top + row / 367 * rect.height;
      assert.ok(Math.abs(project.skylineY(x) - expected) <= 2.01 * rect.height / 367);
    }
    assert.equal(project.skylineY(rect.left - 1), null);
    assert.equal(project.skylineY(rect.left + rect.width + 1), null);
    assert.equal(project.skylineY(rect.left - 20, true), project.skylineY(rect.left));
    assert.equal(project.skylineY(rect.left + rect.width + 20, true), project.skylineY(rect.left + rect.width));
  }
});

// DEM skyline bearings and elevations with their matching pixels in the 900px photo.
const samples = [
  [241.136, 12.110, 166, 278.5],
  [241.313, 12.246, 168.3, 278.5], // Bear Peak
  [257.654, 7.405, 361, 340.5],
  [276.115, 10.795, 563.4, 300.5], // Green Mountain
  [276.760, 10.448, 571, 303.7],
];

test('Mesa Lab windows follow Boulder twilight and stay on the photographed facade', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({reducedMotion: 'reduce'});
  await page.goto(new URL('/glass/', process.env.GLASS_TEST_URL).href);
  const windows = page.locator('.ncar-windows');
  assert.equal(await windows.count(), 1);

  const settings = page.locator('.sill-notepad');
  await settings.click();
  await page.locator('#preview-date').fill('2026-12-04');
  async function opacityAt(minute) {
    await page.locator('#preview-time').evaluate((input, value) => {
      input.value = value;
      input.dispatchEvent(new Event('input', {bubbles: true}));
    }, String(minute));
    return windows.evaluate(el => Number(getComputedStyle(el).opacity));
  }
  const noon = await opacityAt(720), dusk = await opacityAt(17 * 60), midnight = await opacityAt(0);
  assert.equal(noon, 0);
  assert.ok(noon < dusk && dusk < midnight && midnight < 1);
  for (const viewport of [{width: 1440, height: 900}, {width: 390, height: 844}]) {
    await page.setViewportSize(viewport);
    assert.deepEqual(await windows.boundingBox(), await page.locator('.ridge-photo').boundingBox());
  }
});

test('losing the landscape shader restores the photographic view and keeps the same skyline', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({reducedMotion: 'reduce'});
  await page.goto(new URL('/glass/?weather=2', process.env.GLASS_TEST_URL).href);
  const ridge = page.locator('.ridge-photo');
  await page.waitForSelector('.ridge-ready');
  const bounds = await ridge.boundingBox();
  const layer = page.locator('.landscape');
  await layer.waitFor({state: 'visible', timeout: 4000});
  assert.equal(await ridge.isVisible(), false);
  await layer.evaluate(canvas => canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await ridge.waitFor({state: 'visible', timeout: 2000});
  assert.deepEqual(await ridge.boundingBox(), bounds);
  assert.ok(await page.locator('.scenery-clouds').isVisible());
});

test('the sky uses the same lens for atmospheric scattering, even with the sun behind the viewer', () => {
  const project = ridgeProjector({left: -380, top: 560, width: 1100, height: 202});
  const [cx, cy, focal] = project.lens;
  const [x, y, z] = project.direction(270, 15);
  const point = project(270, 15);
  assert.ok(Math.abs(cx + focal * x / z - point.x) < .2);
  assert.ok(Math.abs(cy + focal * y / z - point.y) < .2);
  const morning = project.direction(100, 22);
  assert.ok(morning[2] < 0);
  assert.ok(Math.abs(Math.hypot(...morning) - 1) < 1e-8);
});

test('patchy snow brightens the slopes without doubling the rock edges', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
  const date = new Date('2026-03-23T18:00:00Z');
  await page.clock.setFixedTime(date);
  await page.route('https://**/*', route => route.fulfill({json: {
    current: {time: +date / 1000, temperature_2m: 36, wind_speed_10m: 4, weather_code: 0},
  }}));
  let reading = {observedAt: new Date(+date - 3600000).toISOString(), cover: 'patchy'};
  await page.route('**/conditions/flatirons.json', route => route.fulfill({json: {
    source: 'boulder-flatiron-cam', ...reading,
  }}));
  await page.goto(new URL('/glass/', process.env.GLASS_TEST_URL).href);
  await page.waitForSelector('[data-ridge-snow="patchy"] .landscape-ready .landscape');
  const slope = async () => {
    const png = await page.screenshot({clip: {x: 730, y: 680, width: 330, height: 60}});
    return page.evaluate(async bytes => {
      const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], {type: 'image/png'}));
      const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d');
      ctx.drawImage(image, 0, 0);
      return Array.from(ctx.getImageData(0, 0, image.width, image.height).data).filter((v, i) => i % 4 === 1);
    }, [...png]);
  };
  const snow = await slope();
  reading = {observedAt: date.toISOString(), cover: 'bare'};
  await page.reload();
  await page.waitForSelector('[data-ridge-snow="bare"] .landscape-ready .landscape');
  const bare = await slope();
  // Corresponding edges have aligned gradients even as the light changes.
  let dot = 0, a = 0, b = 0;
  for (let i = 331; i < snow.length - 331; i++) {
    if (i % 330 === 0 || i % 330 === 329) continue;
    for (const d of [1, 330]) {
      const x = snow[i + d] - snow[i - d], y = bare[i + d] - bare[i - d];
      dot += x * y;
      a += x * x;
      b += y * y;
    }
  }
  assert.ok(snow.some((v, i) => v > bare[i] + 12), 'snow is visible');
  const alignment = dot / Math.sqrt(a * b);
  assert.ok(alignment > .92, 'edge alignment was ' + alignment);
});

test('sunset clouds keep the premultiplied colors WebKit needs for translucent edges', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 393, height: 732}, reducedMotion: 'reduce'});
  await page.clock.setFixedTime(new Date('2026-12-16T23:30:00Z'));
  await page.goto(new URL('/glass/?weather=2', process.env.GLASS_TEST_URL).href);
  const layer = page.locator('.lit-clouds .landscape');
  await layer.waitFor({timeout: 5000});
  const valid = await layer.evaluate(canvas => {
    const gl = canvas.getContext('webgl2');
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);
    window.GlassLandscape.render();
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    for (let i = 0; i < pixels.length; i += 4) {
      if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > pixels[i + 3]) return false;
    }
    return true;
  });
  assert.ok(valid, 'no channel should exceed its alpha before compositing');
});
