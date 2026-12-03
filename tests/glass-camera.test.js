const assert = require('node:assert/strict');
const test = require('node:test');
const { ridgeProjector } = require('../landing_page/glass/camera.js');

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

// DEM skyline bearings and elevations with their matching pixels in the 900px photo.
const samples = [
  [241.136, 12.110, 166, 278.5],
  [257.654, 7.405, 361, 340.5],
  [276.760, 10.448, 571, 303.7],
];
