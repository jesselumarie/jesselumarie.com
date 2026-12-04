const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

function openRoom(saved, light = 'day') {
  const levels = {};
  const document = new EventTarget();
  document.documentElement = {dataset: {light}, style: {setProperty: (k, v) => levels[k] = v}};
  let onSkyChange;
  class MutationObserver {
    constructor(callback) { this.callback = callback; }
    observe(root, options) {
      assert.equal(root, document.documentElement);
      assert.ok(options.attributeFilter.includes('data-light'));
      onSkyChange = this.callback;
    }
    disconnect() { onSkyChange = null; }
  }
  const controls = Object.fromEntries(['room-switch', 'room-darker', 'room-brighter', 'room-light', 'room-pull', 'notepad-dimmer'].map(id => {
    const el = new EventTarget();
    el.setAttribute = (key, value) => el[key] = value;
    return [id, el];
  }));
  document.getElementById = id => controls[id];
  const source = readFileSync(require.resolve('../landing_page/glass/room-light.js'), 'utf8');
  const storage = new Map(saved);
  const localStorage = {getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v)};
  const pull = controls['room-pull'];
  const window = new EventTarget();
  const sounds = [];
  window.GlassSound = {light: cue => sounds.push(cue)};
  pull.offsetWidth = 44;
  controls['pull-beads'] = {querySelectorAll: () => []};
  let slide;
  window.mountLampPull = (control, toggle, isLit, reflect, dimming) => {
    assert.equal(control, pull);
    pull.addEventListener('click', toggle);
    slide = dimming;
  };
  runInNewContext(source, {document, localStorage, window, MutationObserver});
  const beforePaint = Number(levels['--room-level']);
  document.dispatchEvent(new Event('readystatechange'));
  document.dispatchEvent(new Event('DOMContentLoaded'));
  const dimmer = controls['notepad-dimmer'];
  return {beforePaint, levels, storage, controls, slide, sounds, changeSky(light) {
    document.documentElement.dataset.light = light;
    onSkyChange?.();
  }, toggle: () => controls['room-switch'].dispatchEvent(new Event('click')), dim(n) {
    dimmer.value = String(n);
    dimmer.dispatchEvent(new Event('input'));
    dimmer.dispatchEvent(new Event('change'));
  }};
}

test('a fresh nighttime pane starts with two dimmer dots and follows the sky until a visitor adjusts it', () => {
  const room = openRoom(undefined, 'night');
  assert.equal(room.beforePaint, .25);
  assert.equal(room.controls['notepad-dimmer'].value, '25');
  room.changeSky('day');
  assert.equal(Number(room.levels['--room-level']), 1);
  assert.equal(room.controls['notepad-dimmer']['aria-valuetext'], '100%');
  room.changeSky('night');
  assert.equal(Number(room.levels['--room-level']), .25);
  assert.equal(room.storage.size, 0);
  room.dim(68);
  room.changeSky('day');
  assert.equal(Number(room.levels['--room-level']), .68);
  assert.equal(openRoom(room.storage, 'night').beforePaint, .68);
});

test('power clicks and brightness ticks follow the visitor at the wall, chain and notepad', () => {
  const room = openRoom(undefined, 'night');
  room.changeSky('day');
  assert.deepEqual(room.sounds, []);
  room.controls['room-brighter'].dispatchEvent(new Event('click')); // Already at full brightness.
  room.toggle();
  room.controls['room-pull'].dispatchEvent(new Event('click'));
  room.controls['room-darker'].dispatchEvent(new Event('click'));
  room.dim(40);
  room.slide.move(8);
  room.slide.move(9); // Still within the same indicator band.
  room.slide.move(30);
  room.slide.finish(false);
  assert.deepEqual(room.sounds, ['off', 'on', 'step', 'step', 'step', 'step']);
});

test('a manual lights-off choice keeps its remembered brightness across dawn and reload', () => {
  const room = openRoom(undefined, 'night');
  room.toggle();
  room.changeSky('day');
  assert.equal(room.controls['notepad-dimmer'].value, '25');
  const reopened = openRoom(room.storage, 'day');
  reopened.changeSky('night');
  assert.equal(reopened.beforePaint, 0);
  assert.equal(Number(reopened.levels['--room-level']), 0);
  reopened.toggle();
  assert.equal(Number(reopened.levels['--room-level']), .25);
});

test('turning the room off survives a reload before paint and the rocker restores the chosen brightness', () => {
  const room = openRoom();
  assert.equal(room.beforePaint, 1);
  room.dim(45);
  assert.equal(Number(room.levels['--room-level']), .45);
  room.toggle();
  assert.equal(Number(room.levels['--room-level']), 0);
  assert.equal(room.controls['notepad-dimmer'].value, '45', 'the notepad keeps the selected brightness when switched off');
  const reopened = openRoom(room.storage);
  assert.equal(reopened.beforePaint, 0);
  assert.equal(reopened.controls['room-switch']['aria-checked'], 'false');
  assert.equal(reopened.controls['notepad-dimmer'].value, '45');
  reopened.toggle();
  assert.equal(Number(reopened.levels['--room-level']), .45);
  assert.equal(reopened.controls['notepad-dimmer'].value, '45');
});

test('the dimmer can turn the light on, or all the way off without losing its previous setting', () => {
  const room = openRoom();
  room.toggle();
  room.dim(65);
  assert.equal(room.controls['room-switch']['aria-checked'], 'true');
  room.dim(0);
  assert.equal(room.controls['room-switch']['aria-checked'], 'false');
  const reopened = openRoom(room.storage);
  assert.equal(reopened.controls['notepad-dimmer'].value, '0');
  reopened.toggle();
  assert.equal(Number(reopened.levels['--room-level']), .65);
});


test('the mobile lamp pull and notepad share the desktop lighting and persist across layouts', () => {
  const room = openRoom();
  const pull = room.controls['room-pull'];
  const note = room.controls['notepad-dimmer'];
  note.value = '37';
  note.dispatchEvent(new Event('input'));
  note.dispatchEvent(new Event('change'));
  assert.equal(Number(room.levels['--room-level']), .37);
  pull.dispatchEvent(new Event('click'));
  assert.equal(Number(room.levels['--room-level']), 0);
  assert.equal(pull['aria-checked'], 'false');
  const reopened = openRoom(room.storage);
  assert.equal(reopened.beforePaint, 0);
  reopened.toggle();
  assert.equal(reopened.controls['room-pull']['aria-checked'], 'true');
  assert.equal(reopened.controls['notepad-dimmer'].value, '37');
  assert.equal(Number(reopened.levels['--room-level']), .37);
});

test('the two wall keys step actual light output, share the notepad value and remember it', () => {
  const room = openRoom();
  const press = id => room.controls[id].dispatchEvent(new Event('click'));
  room.dim(95);
  press('room-brighter');
  assert.equal(room.controls['notepad-dimmer'].value, '100');
  press('room-darker');
  assert.equal(Number(room.levels['--room-level']), .9);
  assert.equal(openRoom(room.storage).beforePaint, .9);
  room.toggle();
  press('room-darker');
  room.toggle();
  assert.equal(Number(room.levels['--room-level']), .9, 'dimming an unlit room keeps its saved level');
  room.toggle();
  press('room-brighter');
  assert.equal(Number(room.levels['--room-level']), .1, 'the first step up from off is a low light');
  press('room-darker');
  assert.equal(room.controls['room-switch']['aria-checked'], 'false');
  assert.equal(room.controls['notepad-dimmer'].value, '0');
});

test('a sideways pull previews continuously from its starting brightness and commits once on release', () => {
  const room = openRoom(undefined, 'night');
  const read = () => Number(room.levels['--room-level']);
  room.slide.move(-14);
  assert.ok(read() < .25);
  room.slide.move(14);
  const brighter = read();
  assert.ok(brighter > .25 && brighter < 1);
  assert.equal(room.storage.size, 0);
  room.slide.finish(false);
  assert.equal(openRoom(room.storage).beforePaint, brighter);
  room.slide.move(-80);
  assert.equal(read(), 0);
  room.slide.finish(true);
  assert.equal(read(), brighter);
  room.toggle();
  room.slide.move(80);
  assert.equal(read(), 1, 'a rightward pull can brighten an unlit room');
  room.slide.finish(true);
  assert.equal(read(), 0);
  room.toggle();
  assert.equal(read(), brighter, 'cancelling also restores the brightness remembered by the switch');
});

test('the mobile chain shows its reading only while a visitor pulls it', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 390, height: 844}, reducedMotion: 'reduce'});
  await page.goto(new URL('/glass/?night', process.env.GLASS_TEST_URL).href);
  const pull = page.locator('#room-pull');
  const hint = () => pull.evaluate(el => getComputedStyle(el, '::before').content);
  assert.equal(await hint(), 'none');

  const box = await pull.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  assert.equal(await hint(), 'none', 'touching the handle is not yet a pull');
  await page.mouse.move(x + 20, y);
  assert.match(await hint(), /%/);
  await page.mouse.up();
  assert.equal(await hint(), 'none');

  await pull.focus();
  const level = await pull.getAttribute('data-brightness');
  await page.keyboard.press('ArrowLeft');
  assert.notEqual(await pull.getAttribute('data-brightness'), level);
  assert.equal(await hint(), 'none', 'keyboard focus leaves the resting chain clear');
});
