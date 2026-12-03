const assert = require('node:assert/strict');
const test = require('node:test');
const { discharge } = require('../landing_page/glass/lightning.js');

test('a visible strike forks from one continuous channel that disappears behind the ridge', () => {
  let seed = 95;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 0x100000000);
  for (const [width, height] of [[1360, 790], [350, 720]]) {
    const { x, y, channels } = discharge(width, height, true, random);
    const [main, ...branches] = channels;
    assert.deepEqual(main[0], [x, y]);
    assert.ok(x > 0 && x < width && y < height * .7);
    assert.ok(main.at(-1)[1] >= height);
    assert.ok(main.at(-1)[0] > 0 && main.at(-1)[0] < width);
    assert.ok(branches.length > 0);
    for (const branch of branches) {
      assert.ok(main.includes(branch[0]), 'each branch shares an actual point on the main channel');
      assert.ok(branch.at(-1)[1] < height, 'fainter branches dissipate in the sky');
    }
  }
});

test('distant sheet lightning lights the cloud deck without drawing a bolt', () => {
  assert.deepEqual(discharge(1200, 800, false).channels, []);
});

test('regular rain, a background tab, and reduced motion all cancel storm flashes', () => {
  const fs = require('node:fs'), vm = require('node:vm');
  const root = { dataset: { weather: 'rain' } };
  const canvas = { width: 0, height: 0 };
  const motion = { matches: false, addEventListener() {} };
  const document = { documentElement: root, hidden: false, querySelector: () => canvas, addEventListener() {} };
  let sync, pending;
  vm.runInNewContext(fs.readFileSync(require.resolve('../landing_page/glass/lightning.js'), 'utf8'), {
    document, matchMedia: () => motion,
    MutationObserver: class { constructor(callback) { sync = callback; } observe() {} },
    setTimeout(callback, delay) { pending = delay; return 1; },
    clearTimeout() { pending = undefined; },
  });
  assert.equal(pending, undefined);
  root.dataset.weather = 'storm';
  sync();
  assert.ok(pending > 0 && pending < 2000);
  canvas.width = canvas.height = 500;
  document.hidden = true;
  sync();
  assert.equal(pending, undefined);
  assert.equal(canvas.width, 0);
  document.hidden = false;
  motion.matches = true;
  sync();
  assert.equal(pending, undefined);
  motion.matches = false;
  sync();
  assert.ok(pending < 2000);
  root.dataset.weather = 'rain';
  sync();
  assert.equal(pending, undefined);
});
