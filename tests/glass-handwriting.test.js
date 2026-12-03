const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const path = require('node:path');

// The very first frame runs in <head>, before there is a body or a font.
function firstFrame({ reduce = false, navigation = 'navigate' } = {}) {
  const classes = new Set(), timers = new Map(), events = new EventTarget();
  const document = Object.assign(events, {
    fonts: {}, readyState: 'loading', visibilityState: 'visible',
    documentElement: { classList: {
      add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name),
    } },
    querySelectorAll: () => [],
  });
  const window = {
    SVGGeometryElement: class {}, addEventListener() {},
    matchMedia: () => Object.assign(new EventTarget(), { matches: reduce }),
  };
  runInNewContext(readFileSync(path.join(__dirname, '../landing_page/glass/handwriting.js'), 'utf8'), {
    document, window, matchMedia: window.matchMedia,
    performance: { getEntriesByType: () => [{ type: navigation }] },
    setTimeout(fn) { timers.set(fn, fn); return fn; }, clearTimeout(id) { timers.delete(id); },
    cancelAnimationFrame() {},
  });
  return { classes, events, timers };
}

test('an ordinary visit stages the ink before paint and restores it if initialization stalls', () => {
  const { classes, timers } = firstFrame();
  assert.ok(classes.has('writing'));
  for (const fallback of [...timers.values()]) fallback();
  assert.ok(!classes.has('writing'));
});

test('reduced motion, history navigation and early keyboard interaction show the settled page', () => {
  assert.ok(!firstFrame({ reduce: true }).classes.has('writing'));
  assert.ok(!firstFrame({ navigation: 'back_forward' }).classes.has('writing'));
  const { classes, events } = firstFrame();
  events.dispatchEvent(new Event('focusin'));
  assert.ok(!classes.has('writing'));
});

test('a tap on bare glass lets a visitor hear the opening pen without skipping it', () => {
  const { classes, events } = firstFrame();
  events.closest = () => null;
  events.dispatchEvent(new Event('pointerdown'));
  assert.ok(classes.has('writing'));
  events.closest = () => ({ tagName: 'BUTTON' });
  events.dispatchEvent(new Event('pointerdown'));
  assert.ok(!classes.has('writing'));
});
