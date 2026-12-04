const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');

test('the nib lands once per freehand stroke or traced pen path', () => {
  const window = {}, taps = [];
  let now = 0;
  const param = () => ({ setValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = () => ({ connect(next) { return next; }, disconnect() {} });
  const ctx = {
    sampleRate: 22050, currentTime: 0, destination: node(),
    createBuffer(channels, length, rate) {
      return { duration: length / rate, getChannelData: () => new Float32Array(length) };
    },
    createGain: () => ({ ...node(), gain: param() }),
    createBiquadFilter: () => ({ ...node(), frequency: param(), Q: param() }),
    createBufferSource: () => ({ ...node(), playbackRate: param(), start(t) { if (!this.loop) taps.push(t); } }),
  };
  runInNewContext(readFileSync(require.resolve('../landing_page/glass/marker-sound.js'), 'utf8'), {
    window, document: { getElementById: () => null },
  });
  const pen = window.createGlassNib(ctx, () => now);
  pen.stroke(0, 0);
  now = .1;
  pen.stroke(30, 0);
  pen.lift();
  now = .2;
  pen.stroke(30, 0);
  pen.lift();
  const path = {};
  now = .3;
  pen.trace(path, 2, 1);
  now = .4;
  pen.trace(path, 8, 1);
  now = .5;
  pen.trace({}, 2, 1);
  assert.deepEqual(taps, [0, .2, .3, .5]);
});

test('remembered mute stays silent and blocked strokes are discarded until a gesture', () => {
  const document = new EventTarget(), toggle = new EventTarget(), window = new EventTarget();
  const storage = new Map([['glass-marker-sounds', 'off']]);
  let contexts = 0, resumes = 0;
  window.AudioContext = class {
    constructor() { contexts++; this.state = 'suspended'; }
    resume() { resumes++; return Promise.resolve(); }
  };
  toggle.parentElement = { hidden: true };
  document.getElementById = () => toggle;
  runInNewContext(readFileSync(path.join(__dirname, '../landing_page/glass/marker-sound.js'), 'utf8'), {
    window, document, setTimeout, clearTimeout,
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
  });
  assert.equal(toggle.checked, false);
  window.GlassSound.wipe(16, 24, .6);
  window.GlassSound.stroke(8, 14);
  document.dispatchEvent(new Event('pointerdown'));
  assert.equal(contexts, 0);

  toggle.checked = true;
  toggle.dispatchEvent(new Event('change'));
  assert.equal(storage.get('glass-marker-sounds'), 'on');
  assert.equal(contexts, 1);
  assert.equal(resumes, 1);
  // An automatic trace must neither keep requesting playback nor measure a
  // hidden SVG path while the browser is still waiting for user activation.
  window.GlassSound.trace(null, 25);
  window.GlassSound.stroke(50, 40);
  window.GlassSound.wipe(60, 40);
  window.GlassSound.lift();
  assert.equal(resumes, 1);
});
