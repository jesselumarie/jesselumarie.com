const test = require('node:test');
const assert = require('node:assert/strict');
const { sample, ribbon } = require('../landing_page/glass/drawing');

test('marker contact follows stylus pressure and gets finer during a quick mouse stroke', () => {
  const point = (x, time, pressure, type, last) => sample(x, 80, time, pressure, type, last, 400, 200);
  const down = point(40, 0, .5, 'mouse');
  assert.equal(down.x, .1);
  assert.equal(down.y, .4);
  assert.ok(point(70, 100, .8, 'pen').r > point(70, 100, .2, 'pen').r);
  assert.ok(point(70, 3, .5, 'mouse', down).r < point(70, 90, .5, 'mouse', down).r);
  assert.equal(point(40.1, 2, .5, 'mouse', down), null);
});

test('a tap leaves a closed chisel print, repositioned with the glass on resize', () => {
  const tap = sample(40, 50, 1, .5, 'mouse', null, 200, 100);
  const path = (width, height) => ribbon([tap], width, height, 1, 0, false);
  const start = d => d.match(/^M(-?[\d.]+) (-?[\d.]+)/).slice(1).map(Number);
  const normal = path(200, 100), resized = path(400, 150);
  assert.match(normal, /A.*A.*Z$/);
  const a = start(normal), b = start(resized);
  assert.ok(Math.abs(b[0] - a[0] - 40) < .02 && Math.abs(b[1] - a[1] - 25) < .02);
});
