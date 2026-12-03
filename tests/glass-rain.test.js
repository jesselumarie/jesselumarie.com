const assert = require('node:assert/strict');
const test = require('node:test');
const { rainField, fallingRain } = require('../landing_page/glass/rain.js');

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

test('airborne drops fall at different speeds and lean into the preview wind', () => {
  const rain = fallingRain(800, 500, .56, seededRandom(1581));
  const visible = rain.streaks.filter(p => p.x > 100 && p.y < 400);
  const starts = visible.map(p => ({ x: p.x, y: p.y }));
  rain.advance(.1, 0);
  const distances = visible.map((p, i) => p.y - starts[i].y);
  assert.ok(Math.min(...distances) > 0);
  assert.ok(Math.max(...distances) > 2 * Math.min(...distances));
  assert.ok(visible.every((p, i) => Math.abs((p.x - starts[i].x) / distances[i]) < .12));
  rain.advance(0, 35);
  assert.ok(visible.every(p => p.lean < -.16), 'a still preview should also show the wind direction');
  const count = rain.streaks.length;
  rain.configure(800, 500, 1);
  assert.ok(rain.streaks.length > count && rain.streaks.includes(visible[0]));
});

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
        if (drop.evaporation) continue;
        if (drop.impactAge == null) assert.ok(drop.r < 1, 'gentle arrivals start tiny');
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

test('occasional impacts on the pane throw a spray of separate beads that pin to the glass', () => {
  const rain = rainField(420, 640, .75, seededRandom(806));
  const born = new Set(), spray = new Map();
  for (let i = 0; i < 900; i++) {
    rain.advance(1 / 60);
    for (const d of rain.drops) {
      if (d.impactAge != null) born.add(d);
      if (d.flight && !spray.has(d)) spray.set(d, [d.x, d.y]);
    }
  }
  assert.ok(born.size >= 2 && spray.size >= born.size * 2);
  const settled = [...spray.keys()].filter(d => !d.merged && !d.flight);
  assert.ok(settled.length >= 3);
  for (const d of settled) {
    const [x, y] = spray.get(d);
    const travel = Math.hypot(d.x - x, d.y - y);
    assert.ok(travel > 1 && travel < 25, 'satellites skid within the local splash');
  }
  const xy = settled.map(d => [d.x, d.y]);
  rain.advance(.1);
  assert.ok(settled.every((d, i) => d.x === xy[i][0] && d.y === xy[i][1]));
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
    if (!merged && !rain.drops.includes(neighbor)) {
      assert.ok(runner.r ** 3 >= volume);
      merged = true;
    }
  }
  assert.ok(merged);
  assert.ok(lastY > 180 + runner.r, 'the complete lens crosses the sill');
  assert.ok(!rain.drops.includes(runner));
});

test('a large sliding drop sheds separate beads of its own water along a drying trail', () => {
  const rain = rainField(200, 420, .56, seededRandom(135));
  const [runner] = rain.drops;
  Object.assign(runner, { x: 100, y: 30, r: 6, grip: 4, runLeft: 800, feed: 0, spread: 0 });
  const initialVolume = runner.r ** 3;
  const pearls = new Set();
  let shedVolume = 0;
  for (let i = 0; i < 160; i++) {
    rain.drops = rain.drops.filter(drop => drop === runner || pearls.has(drop));
    rain.advance(.05);
    for (const drop of rain.drops) {
      if (!drop.evaporation || pearls.has(drop)) continue;
      pearls.add(drop);
      shedVolume += drop.r ** 3;
      assert.ok(drop.r > .4 && drop.r < 1.5 && drop.y < runner.y - runner.r);
      assert.ok(rain.tracks.some(t => Math.hypot(t.endX - drop.x, t.endY - drop.y) < 5));
    }
  }
  assert.ok(pearls.size >= 3 && pearls.size < rain.tracks.length / 2);
  assert.ok(rain.tracks.some(t => t.gloss > .4) && rain.tracks.some(t => t.gloss < .08),
    'wet patches break into beads with optically thin gaps between them');
  assert.ok(Math.abs(initialVolume - runner.r ** 3 - shedVolume) < .01);
  const first = rain.tracks[0];
  assert.ok(first.y < 44 && first.life > 0, 'the original wet lane is still visible after eight seconds');
  rain.drops = rain.drops.filter(drop => pearls.has(drop));
  const pearl = rain.drops.at(-1);
  const arriving = { ...runner, x: pearl.x, y: pearl.y - 2, r: 3, grip: 2.9, speed: 2 };
  rain.drops.push(arriving);
  rain.advance(.01);
  assert.ok(!rain.drops.includes(pearl) && arriving.r > 3, 'a later drop collects a shed bead');
  for (let i = 0; i < 600; i++) {
    rain.drops = rain.drops.filter(drop => pearls.has(drop));
    rain.advance(.1);
  }
  assert.equal(rain.tracks.length, 0);
  assert.ok(rain.drops.every(drop => !pearls.has(drop)), 'isolated pearls eventually evaporate');
});

test('a nearby runner converges onto an earlier fresh lane as it slides', () => {
  const rain = rainField(160, 280, .56, seededRandom(286));
  const [leader, follower] = rain.drops;
  Object.assign(leader, { x: 65, y: 25, r: 5, grip: 3.5, runLeft: 500,
    slope: .22, nextSlope: .22, feed: 0, spread: 0 });
  for (let i = 0; i < 400 && leader.y < 168; i++) {
    rain.drops = [leader];
    rain.advance(.05);
  }
  assert.ok(leader.y >= 168, 'the leader travels far enough to wet a lane');
  const center = y => 65 + (y - 25) * .22;
  Object.assign(follower, { x: center(44) - 4, y: 44, r: 5, grip: 3.5, runLeft: 500,
    nextSlope: -.24, feed: 0, spread: 0 });
  const dry = rainField(160, 280, .56, seededRandom(286));
  const control = { ...follower };
  let closest = Infinity, worst = 0;
  for (let i = 0; i < 400 && follower.y < 116; i++) {
    rain.drops = [follower];
    dry.drops = [control];
    const x = follower.x;
    rain.advance(.05);
    dry.advance(.05);
    assert.ok(Math.abs(follower.x - x) < 1, 'no snap to the track');
    if (follower.y > 70) {
      const error = Math.abs(follower.x - center(follower.y));
      closest = Math.min(closest, error);
      worst = Math.max(worst, error);
    }
  }
  assert.ok(follower.y >= 116, 'the follower travels through the wet lane');
  assert.ok(closest < 1 && worst < 2, 'the follower traces the lane despite its natural opposite drift');
  assert.ok(Math.abs(control.x - center(control.y)) > 20, 'the same runner on dry glass takes its own route');
});

test('a running bead catches and releases on the glass and takes short sideways bends', () => {
  const rain = rainField(320, 900, .56, seededRandom(6094));
  const [bead] = rain.drops;
  Object.assign(bead, { x: 160, y: 60, r: 5.2, grip: 4, spread: 0, feed: 0 });
  let wasRunning = false, caught = false, releases = 0, minSlope = 0, maxSlope = 0;
  for (let frame = 0; frame < 30 * 40; frame++) {
    rain.drops.splice(1); // Follow this bead without other impacts changing its mass.
    const { x, y } = bead;
    rain.advance(.025);
    if (wasRunning && bead.speed < 1.5) caught = true;
    if (bead.speed > 6) {
      if (caught) releases++;
      caught = false;
      wasRunning = true;
      const slope = (bead.x - x) / (bead.y - y);
      minSlope = Math.min(minSlope, slope);
      maxSlope = Math.max(maxSlope, slope);
    }
  }
  assert.ok(releases >= 3, 'the same bead visibly slows and breaks free several times');
  assert.ok(minSlope < -.12 && maxSlope > .12, 'successive runs bend to both sides');
  assert.ok(bead.y > 210 && bead.y < 660, 'the bead drains slowly overall');
});

test('a side impact keeps its incoming lobe through contact and settles without losing water', () => {
  const rain = rainField(180, 180, .56, seededRandom(8922));
  const [pinned, incoming] = rain.drops;
  rain.drops.splice(2);
  Object.assign(pinned, { x: 80, y: 70, r: 5, grip: 9, feed: 0, spread: 0 });
  Object.assign(incoming, { x: 86.5, y: 71, r: 3, grip: 9, feed: 0, spread: 0 });
  const volume = pinned.r ** 3 + incoming.r ** 3;
  rain.advance(.01);
  assert.ok(!rain.drops.includes(incoming));
  assert.ok(pinned.join, 'the optical surface still contains the incoming bead');
  assert.equal(pinned.join.dx, 6.5);
  assert.equal(pinned.join.dy, 1);
  assert.ok(Math.abs(pinned.join.fraction * volume - 27) < 1e-10);
  assert.ok(rain.moving, 'the neck animates even while both beads are pinned');
  rain.advance(.1);
  assert.ok(pinned.join.age > 0);
  for (let i = 0; i < 14; i++) rain.advance(.04);
  assert.equal(pinned.join, null);
  assert.equal(pinned.x, 80);
  assert.equal(pinned.y, 70);
  assert.ok(Math.abs(pinned.r ** 3 - volume) < 1e-10);
});
