(() => {
  // tool-foley.wav is a mono 24 kHz edit of two CC0 field recordings.
  // Marker landings and drag: https://freesound.org/people/PickleJones/sounds/257016/
  // Whiteboard eraser sliding: https://freesound.org/people/FableVision_Studios/sounds/182868/
  const decoded = new WeakMap(), loading = new WeakMap();
  async function prepare(context) {
    if (decoded.has(context)) return;
    if (!loading.has(context)) {
      const request = (async () => {
        const response = await fetch('/glass/tool-foley.wav');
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
    const start = wiping ? 2.023 : .300, end = wiping ? buffer.duration : 2.023;
    const output = context.createGain(), drag = context.createGain();
    drag.gain.value = 0;
    drag.connect(output).connect(context.destination);
    let contact, x, y, lastTime = -Infinity, lastTap = -Infinity, speed, scale = 1;
    let rub, rubEnds = 0, tapIndex = Math.floor(Math.random() * 3);

    function land(t, pressure) {
      const hit = context.createBufferSource(), level = context.createGain();
      hit.buffer = buffer;
      level.gain.value = .11 + .065 * pressure;
      hit.connect(level).connect(output);
      hit.onended = () => { hit.disconnect(); level.disconnect(); };
      tapIndex = (tapIndex + 1 + Math.floor(Math.random() * 2)) % 3;
      hit.start(t, tapIndex * .100, .081);
      lastTap = t;
    }

    function move(id, nx, ny, pressure) {
      const t = clock();
      if (id !== contact) {
        // A brief lift inside a handwritten letter barely leaves the pane.
        if (!wiping && (id === 'freehand' || (t - lastTime > .14 && t - lastTap > .27))) land(t, pressure);
        contact = id; x = nx; y = ny; lastTime = t; speed = 0;
        return;
      }
      const distance = Math.hypot(nx - x, ny - y);
      if (distance < .12) return;
      const dt = Math.max(.006, t - lastTime);
      speed += (distance / dt - speed) * (1 - Math.exp(-dt / .045));
      x = nx; y = ny; lastTime = t;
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
      // Play the original fibers at the speed they were recorded. Movement
      // controls contact volume. A held tool falls quiet even without pointerup.
      const motion = speed / (speed + 180);
      const level = (wiping ? .010 + .033 * motion : .035 + .15 * motion) * (.76 + .45 * pressure);
      drag.gain.cancelScheduledValues(t);
      drag.gain.setTargetAtTime(level, t, wiping ? .020 : .011);
      drag.gain.setTargetAtTime(0, t + .042, .013);
      rubEnds = t + .17;
      rub.stop(rubEnds);
    }
    return {
      stroke(nx, ny, pressure = .5) { move('freehand', nx, ny, pressure); },
      trace(path, distance, pathScale) {
        if (contact !== path) {
          const matrix = pathScale == null && path.getScreenCTM();
          scale = pathScale ?? (matrix ? Math.hypot(matrix.a, matrix.b) : 1);
        }
        move(path, distance * scale, 0, .48);
      },
      lift() {
        const t = clock();
        drag.gain.cancelScheduledValues(t);
        drag.gain.setTargetAtTime(0, t, .011);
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
    stroke(x, y, pressure) { contact()?.stroke(x, y, pressure); },
    wipe(x, y, pressure) { contact(true)?.stroke(x, y, pressure); },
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
