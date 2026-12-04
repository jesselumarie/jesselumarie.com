const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');

test('recorded contacts follow pen lifts and ignore tiny breaks within a letter', async () => {
  const window = {}, starts = [];
  let now = 0, fetches = 0;
  const param = () => ({ setValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = () => ({ connect(next) { return next; }, disconnect() {} });
  const atlas = { duration: 5.339 };
  const ctx = {
    currentTime: 0, destination: node(), decodeAudioData: async () => atlas,
    createGain: () => ({ ...node(), gain: param() }),
    createBufferSource: () => ({
      ...node(), stop() {}, start(at, offset) { starts.push({ at, offset, loop: !!this.loop, buffer: this.buffer }); },
    }),
  };
  runInNewContext(readFileSync(require.resolve('../landing_page/glass/marker-sound.js'), 'utf8'), {
    window, document: { getElementById: () => null },
    fetch: async () => { fetches++; return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) }; },
  });
  await Promise.all([window.prepareGlassSounds(ctx), window.prepareGlassSounds(ctx)]);
  assert.equal(fetches, 1);
  const pen = window.createGlassNib(ctx, () => now);
  pen.stroke(0, 0);
  now = .05;
  pen.stroke(0, 0);
  assert.equal(starts.length, 1, 'holding the tool still only sounds the landing');
  now = .1;
  pen.stroke(30, 0);
  pen.lift();
  now = .2;
  pen.stroke(30, 0);
  pen.lift();
  now = .7;
  pen.trace({}, 2, 1);
  now = .78;
  pen.trace({}, 2, 1);
  now = .84;
  pen.trace({}, 1, 1);
  pen.lift();
  now = 1.3;
  pen.trace({}, 2, 1);
  assert.deepEqual(starts.filter(s => !s.loop).map(s => s.at), [0, .2, .7, 1.3]);
  assert(starts.some(s => s.loop));
  assert(starts.every(s => s.buffer === atlas));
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
