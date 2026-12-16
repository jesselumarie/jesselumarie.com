(() => {
  // tool-foley.wav is a mono 24 kHz edit of two CC0 field recordings.
  // Marker landings and drag: https://freesound.org/people/PickleJones/sounds/257016/
  // Whiteboard eraser sliding: https://freesound.org/people/FableVision_Studios/sounds/182868/
  const decoded = new WeakMap(), loading = new WeakMap();
  async function prepare(context) {
    if (decoded.has(context)) return;
    if (!loading.has(context)) {
      const request = (async () => {
        const response = await fetch('/glass/tool-foley.wav?v=contact');
        if (!response.ok) throw Error('Could not load glass tool sounds');
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        decoded.set(context, buffer);
      })();
      loading.set(context, request);
    }
    try { await loading.get(context); } finally { loading.delete(context); }
  }

  function createTool(context, wiping, clock = () => context.currentTime) {
    const buffer = decoded.get(context);
    // The two friction beds have crossfaded loop points. Keep the field
    // recording at native pitch and vary the resonance of the loaded tip.
    const start = wiping ? 1.500 : .300, end = wiping ? buffer.duration : 1.500;
    const output = context.createStereoPanner(), drag = context.createGain();
    const fibers = context.createBiquadFilter(), contactTone = context.createBiquadFilter();
    fibers.type = 'lowpass';
    fibers.Q.value = -2;
    contactTone.type = 'peaking';
    contactTone.Q.value = wiping ? 1.2 : 14;
    contactTone.gain.value = 0;
    drag.gain.value = 0;
    drag.connect(contactTone).connect(fibers).connect(output).connect(context.destination);
    let contact, x, y, lastTime = -Infinity, lastTap = -Infinity, speed, scale = 1;
    let lastSample, ux = 0, uy = 0, grip = 1, lastDrag = -Infinity;
    let rub, rubEnds = 0, tapIndex = Math.floor(Math.random() * 3);

    function land(t, pressure) {
      const hit = context.createBufferSource(), level = context.createGain();
      hit.buffer = buffer;
      level.gain.value = .075 + .075 * pressure;
      hit.connect(level).connect(output);
      hit.onended = () => { hit.disconnect(); level.disconnect(); };
      tapIndex = (tapIndex + 1 + Math.floor(Math.random() * 2)) % 3;
      hit.start(t, tapIndex * .100, .081);
      lastTap = t;
    }

    function move(id, nx, ny, pressure, sampleTime, pan) {
      const t = clock();
      // Coalesced pen points share an audio clock tick, but each carries
      // its own input timestamp. Only the latter measures hand velocity.
      const at = sampleTime ?? t;
      if (pan != null) output.pan.setTargetAtTime(pan, t, .028);
      if (id !== contact) {
        // A brief lift inside a handwritten letter barely leaves the pane.
        if (!wiping && (id === 'freehand' || (t - lastTime > .14 && t - lastTap > .27))) land(t, pressure);
        contact = id; x = nx; y = ny; lastTime = t; lastSample = at;
        speed = ux = uy = 0;
        grip = 1;
        return;
      }
      const dx = nx - x, dy = ny - y, distance = Math.hypot(dx, dy);
      if (distance < .12) return;
      if (at - lastSample > .12) speed = ux = uy = 0;
      const dt = Math.max(.001, Math.min(.060, at - lastSample));
      const bend = speed ? (1 - (dx * ux + dy * uy) / distance) * .5 : 0;
      ux = dx / distance; uy = dy / distance;
      // When the hand reverses, the compressed fibers spring back before
      // bending the other way. A broad felt pad takes longer to settle.
      grip += (1 - grip) * (1 - Math.exp(-dt / (wiping ? .046 : .024)));
      grip *= 1 - .92 * bend;
      speed += (distance / dt - speed) * (1 - Math.exp(-dt / .027));
      x = nx; y = ny; lastTime = lastDrag = t; lastSample = at;
      if (!rub || t >= rubEnds) {
        rub = context.createBufferSource();
        rub.buffer = buffer;
        rub.loop = true;
        rub.loopStart = start;
        rub.loopEnd = end;
        rub.connect(drag);
        const source = rub;
        source.onended = () => source.disconnect();
        rub.start(t, start + Math.random() * (end - start));
      }
      const motion = grip * speed / (speed + (wiping ? 540 : 235));
      const load = .46 + .85 * pressure;
      const across = Math.abs(.37 * ux + .93 * uy);
      const level = (wiping ? .008 + .17 * motion : .021 + .207 * motion) * load;
      // The broad felt has a soft lower swish. A chisel tip catches across
      // its edge and briefly brings out a narrow squeak in the recording.
      fibers.frequency.setTargetAtTime(wiping ? 670 + 3230 * motion : 1790 + 3210 * motion, t, .014);
      contactTone.frequency.setTargetAtTime(wiping ? 360 + 1110 * motion : 1390 + 625 * motion + 257 * across, t, .012);
      contactTone.gain.setTargetAtTime(wiping ? 4 * motion : (2 + 8 * across + 5 * bend) * load, t, .012);
      drag.gain.cancelScheduledValues(t);
      drag.gain.setTargetAtTime(level, t, wiping ? .010 : .007);
      drag.gain.setTargetAtTime(0, t + .038, wiping ? .019 : .012);
      rubEnds = t + .17;
      rub.stop(rubEnds);
    }
    return {
      stroke(nx, ny, pressure = .5, time, width) {
        move('freehand', nx, ny, pressure, time == null ? null : time / 1000,
          width ? .56 * (Math.min(1, Math.max(0, nx / width)) - .5) : 0);
      },
      trace(path, distance, pathScale) {
        if (contact !== path) {
          const matrix = pathScale == null && path.getScreenCTM();
          scale = pathScale ?? (matrix ? Math.hypot(matrix.a, matrix.b) : 1);
        }
        const point = path.getPointAtLength(distance);
        move(path, point.x * scale, point.y * scale, .48, null, 0);
      },
      lift() {
        // A one-event flick still gets a short attack before release.
        const t = Math.max(clock(), lastDrag + .014);
        drag.gain.cancelScheduledValues(t);
        drag.gain.setTargetAtTime(0, t, wiping ? .017 : .009);
        contact = null;
      },
      stop() { rub?.stop(); output.disconnect(); drag.disconnect(); },
    };
  }

  window.prepareGlassSounds = prepare;
  window.createGlassNib = (context, clock) => createTool(context, false, clock);
  const Context = window.AudioContext || window.webkitAudioContext;
  const toggle = document.getElementById('marker-sounds');
  if (!Context || !toggle) return;
  const preference = 'glass-marker-sounds';
  let enabled = true, context, pen, felt;
  let lightRecording, playingClick, lightRequest = 0, lastTick = -Infinity;
  try { enabled = localStorage.getItem(preference) !== 'off'; } catch {}
  toggle.checked = enabled;
  toggle.parentElement.hidden = false;

  // Three 120 ms slots at recorded speed, with the dimmer already mixed softer.
  // Rocker: https://freesound.org/people/xyzr_kx/sounds/156648/ (CC0)
  // Button: https://freesound.org/people/SirBagel/sounds/732816/ (CC0)
  function loadLight() {
    return lightRecording ??= (async () => {
      const response = await fetch('/glass/light-foley.wav');
      if (!response.ok) throw Error('Could not load light switch sounds');
      return context.decodeAudioData(await response.arrayBuffer());
    })().catch(error => { lightRecording = null; throw error; });
  }
  async function light(cue, event) {
    if (!event?.isTrusted || !enabled || document.hidden || !context) return;
    const now = performance.now();
    if (cue === 'step' && now - lastTick < 90) return;
    if (cue === 'step') lastTick = now;
    const request = ++lightRequest;
    try {
      const activation = context.state === 'running' ? null : context.resume();
      const [buffer] = await Promise.all([loadLight(), activation]);
      // Discard an old click if a slow download or an autoplay prompt outlasts the gesture.
      if (request !== lightRequest || performance.now() - now > 450 || context.state !== 'running') return;
      playingClick?.stop();
      const click = playingClick = context.createBufferSource();
      click.buffer = buffer;
      click.connect(context.destination);
      click.onended = () => {
        click.disconnect();
        if (playingClick === click) playingClick = null;
      };
      const offsets = {on: 0, off: .120, step: .240};
      click.start(0, offsets[cue], .120);
    } catch { /* The light still works when audio is unavailable. */ }
  }
  function wake(gesture = false) {
    if (!enabled || document.hidden) return;
    try {
      if (!context || (gesture && !decoded.has(context) && !loading.has(context))) {
        if (!context) {
          context = new Context();
          loadLight().catch(() => {});
        }
        prepare(context).catch(() => {}); // The next gesture can retry a failed download.
      }
      if (gesture && context.state !== 'running') context.resume().catch(() => {});
    } catch { return; }
    if (context.state === 'running' && decoded.has(context)) return context;
  }
  function rest() {
    lightRequest++;
    playingClick?.stop();
    pen?.stop(); felt?.stop();
    pen = felt = null;
  }
  function contact(wiping = false) {
    const running = wake();
    if (running) {
      if (wiping) return felt ??= createTool(running, true);
      return pen ??= createTool(running, false);
    }
  }
  window.GlassSound = {
    light,
    // Use the unlocked window mixer and the same mute switch as the pen.
    camera() { return enabled && !document.hidden && context?.state === 'running' ? context : null; },
    stroke(...args) { contact()?.stroke(...args); },
    wipe(...args) { contact(true)?.stroke(...args); },
    trace(path, distance, scale) { contact()?.trace(path, distance, scale); },
    lift() { pen?.lift(); felt?.lift(); },
  };
  function unlock() { wake(true); }
  document.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  document.addEventListener('pointerup', unlock, { capture: true, passive: true });
  document.addEventListener('click', unlock, { capture: true });
  document.addEventListener('keydown', unlock, { capture: true });
  toggle.addEventListener('change', () => {
    enabled = toggle.checked;
    try { localStorage.setItem(preference, enabled ? 'on' : 'off'); } catch {}
    if (enabled) unlock();
    else rest();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) rest(); });
  window.addEventListener('pagehide', rest);
})();
