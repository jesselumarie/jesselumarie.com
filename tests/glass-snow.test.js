const assert = require('node:assert/strict');
const test = require('node:test');
const { snowField } = require('../landing_page/glass/snow.js');

function field(code) {
  let seed = 6094;
  return snowField(800, 600, code, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  });
}

test('light and heavy snowfall have distinct densities within a fixed rendering budget', () => {
  const snow = field(71);
  const light = snow.flakes.length;
  snow.configure(800, 600, 73);
  const moderate = snow.flakes.length;
  snow.configure(800, 600, 75);
  assert.ok(light < moderate && moderate < snow.flakes.length);
  snow.configure(7680, 4320, 86);
  assert.ok(snow.flakes.length <= 1000);
});

test('wind carries nearby flakes farther than distant snow, and flakes fall at different speeds', () => {
  const calm = field(73), breezy = field(73);
  const starts = calm.flakes.map(p => ({ ...p }));
  for (let i = 0; i < 15; i++) {
    calm.advance(1 / 30, 0);
    breezy.advance(1 / 30, 16);
  }
  const displacement = {near: [], far: []}, falls = {near: [], far: []};
  starts.forEach((p, i) => {
    if (p.x < 100 || p.x > 700 || p.y > 460) return;
    const group = p.depth > .75 ? 'near' : p.depth < .25 ? 'far' : null;
    if (!group) return;
    displacement[group].push(calm.flakes[i].x - breezy.flakes[i].x);
    falls[group].push(calm.flakes[i].y - p.y);
  });
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  assert.ok(mean(displacement.near) > 2 * mean(displacement.far));
  assert.ok(mean(falls.near) > 2 * mean(falls.far));
});
