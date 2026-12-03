const test = require('node:test');
const assert = require('node:assert/strict');
const { sample, ribbon, visibleInk } = require('../landing_page/glass/drawing');

test('marker contact follows stylus pressure and gets finer during a quick mouse stroke', () => {
  const point = (x, time, pressure, type, last) => sample(x, 80, time, pressure, type, last, 400, 200);
  const down = point(40, 0, .5, 'mouse');
  assert.equal(down.x, .1);
  assert.equal(down.y, .4);
  assert.ok(point(70, 100, .8, 'pen').weight > point(70, 100, .2, 'pen').weight);
  assert.ok(point(70, 3, .5, 'mouse', down).weight < point(70, 90, .5, 'mouse', down).weight);
  assert.equal(point(40.1, 2, .5, 'mouse', down), null);
});

test('a tap leaves a closed nib print, repositioned with the glass on resize', () => {
  const tap = sample(40, 50, 1, .5, 'mouse', null, 200, 100);
  const path = (width, height) => ribbon([tap], width, height, 1, 0, false, 8);
  const start = d => d.match(/^M(-?[\d.]+) (-?[\d.]+)/).slice(1).map(Number);
  const normal = path(200, 100), resized = path(400, 150);
  assert.match(normal, /A.*A.*Z$/);
  const a = start(normal), b = start(resized);
  assert.ok(Math.abs(b[0] - a[0] - 40) < .02 && Math.abs(b[1] - a[1] - 25) < .02);
});

test('the same ink contact follows the displayed signature weight while the felt retains its size', () => {
  const tap = sample(40, 50, 1, .5, 'mouse', null, 200, 100);
  function diameter(signatureWidth, wiping) {
    const path = ribbon([tap], 200, 100, 1, 0, wiping, signatureWidth);
    return path.match(/A([\d.]+) ([\d.]+)/).slice(1).map(radius => 2 * Number(radius));
  }
  assert.deepEqual(diameter(8, false), [8, 8]);
  assert.deepEqual(diameter(3, false), [3, 3]);
  assert.deepEqual(diameter(3, true), diameter(8, true));
});

test('undo and redo reconstruct both ink layers across swipes, clearing, and replay', () => {
  const pen = { type: 'pen' }, wipe = { type: 'eraser' }, fresh = { type: 'pen' };
  const edits = [pen, wipe, { type: 'restore' }, { type: 'clear' }, fresh];
  assert.deepEqual(visibleInk(edits, 5), { guest: [fresh], wipes: [], cleared: true });
  assert.deepEqual(visibleInk(edits, 4), { guest: [], wipes: [], cleared: true });
  assert.deepEqual(visibleInk(edits, 3), { guest: [pen, wipe], wipes: [], cleared: false });
  assert.deepEqual(visibleInk(edits, 2), { guest: [pen, wipe], wipes: [wipe], cleared: false });
  assert.deepEqual(visibleInk(edits, 1), { guest: [pen], wipes: [], cleared: false });
  assert.deepEqual(visibleInk(edits, 0), { guest: [], wipes: [], cleared: false });
});
