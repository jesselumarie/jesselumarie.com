const assert = require('node:assert/strict');
const test = require('node:test');
const { rainField } = require('../landing_page/glass/rain.js');

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

test('new rain arrives across the pane, grows in place and continues to replenish the top', () => {
  const rain = rainField(390, 740, .75, seededRandom(6094));
  const known = new Set(rain.drops);
  const arrivals = new Map();
  const bands = new Set();
  let grown = false;
  let lateTop = false;
  for (let step = 0; step < 1800; step++) {
    rain.advance(.1);
    for (const drop of rain.drops) {
      if (!known.has(drop)) {
        known.add(drop);
        assert.ok(drop.r < 1, 'an arriving drop starts tiny');
        arrivals.set(drop, [drop.x, drop.y, drop.r]);
        bands.add(Math.min(3, Math.floor(drop.y / 185)));
        if (step > 1200 && drop.y < 185) lateTop = true;
      }
      const birth = arrivals.get(drop);
      if (birth && drop.x === birth[0] && drop.y === birth[1] && drop.r > birth[2] + .9) grown = true;
    }
    assert.ok(rain.drops.length <= 1800);
  }
  assert.equal(bands.size, 4);
  assert.ok(grown, 'pinned arrivals visibly grow before sliding');
  assert.ok(lateTop, 'new arrivals still reach the top after two minutes');
});

test('a released bead creeps, absorbs a neighboring bead and drains below the sill', () => {
  const rain = rainField(180, 180, .56, seededRandom(8263));
  const [runner, neighbor] = rain.drops;
  rain.drops.splice(2);
  Object.assign(runner, { x: 80, y: 30, r: 4.5, grip: 4.4 });
  Object.assign(neighbor, { x: 80, y: 44, r: 2, grip: 6 });
  const volume = runner.r ** 3 + neighbor.r ** 3;
  let merged = false;
  let lastY = runner.y;
  for (let step = 0; step < 1800 && rain.drops.includes(runner); step++) {
    rain.advance(.1);
    assert.ok(runner.y >= lastY && runner.y - lastY < 7, 'no jump along the glass');
    lastY = runner.y;
    if (!rain.drops.includes(neighbor)) {
      assert.ok(runner.r ** 3 >= volume);
      merged = true;
    }
  }
  assert.ok(merged);
  assert.ok(lastY > 180 + runner.r, 'the complete lens crosses the sill');
  assert.ok(!rain.drops.includes(runner));
});
