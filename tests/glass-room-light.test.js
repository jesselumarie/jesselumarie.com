const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

function openRoom(saved) {
  const levels = {};
  const document = new EventTarget();
  document.documentElement = {style: {setProperty: (k, v) => levels[k] = v}};
  const controls = Object.fromEntries(['room-switch', 'room-dimmer', 'room-light'].map(id => {
    const el = new EventTarget();
    el.setAttribute = (key, value) => el[key] = value;
    return [id, el];
  }));
  document.getElementById = id => controls[id];
  const source = readFileSync(require.resolve('../landing_page/glass/room-light.js'), 'utf8');
  const storage = new Map(saved);
  const localStorage = {getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v)};
  runInNewContext(source, {document, localStorage});
  const beforePaint = Number(levels['--room-level']);
  document.dispatchEvent(new Event('readystatechange'));
  const dimmer = controls['room-dimmer'];
  return {beforePaint, levels, storage, controls, toggle: () => controls['room-switch'].dispatchEvent(new Event('click')), dim(n) {
    dimmer.value = String(n);
    dimmer.dispatchEvent(new Event('input'));
    dimmer.dispatchEvent(new Event('change'));
  }};
}

test('turning the room off survives a reload before paint and the rocker restores the chosen brightness', () => {
  const room = openRoom();
  assert.equal(room.beforePaint, 1);
  room.dim(45);
  assert.equal(Number(room.levels['--room-level']), .45);
  room.toggle();
  assert.equal(Number(room.levels['--room-level']), 0);
  assert.equal(room.controls['room-dimmer'].value, '45', 'the wall slider stays where it was set');
  const reopened = openRoom(room.storage);
  assert.equal(reopened.beforePaint, 0);
  assert.equal(reopened.controls['room-switch']['aria-checked'], 'false');
  assert.equal(reopened.controls['room-dimmer'].value, '45');
  reopened.toggle();
  assert.equal(Number(reopened.levels['--room-level']), .45);
  assert.equal(reopened.controls['room-dimmer'].value, '45');
});

test('the dimmer can turn the light on, or all the way off without losing its previous setting', () => {
  const room = openRoom();
  room.toggle();
  room.dim(65);
  assert.equal(room.controls['room-switch']['aria-checked'], 'true');
  room.dim(0);
  assert.equal(room.controls['room-switch']['aria-checked'], 'false');
  const reopened = openRoom(room.storage);
  assert.equal(reopened.controls['room-dimmer'].value, '0');
  reopened.toggle();
  assert.equal(Number(reopened.levels['--room-level']), .65);
});
