(() => {
  const nibTextures = new WeakMap(), feltTextures = new WeakMap(), taps = new WeakMap();

  // Individual fibers catch and release. The broad eraser makes softer, sparser
  // contacts than the nib. Neither has a sustained vibrating pitch.
  function fillFriction(samples, rate, wiping) {
    const fiber = 1 - Math.exp(-2 * Math.PI * (wiping ? 1250 : 3600) / rate);
    const release = Math.exp(-1 / (rate * (wiping ? .008 : .0035)));
    let grain = 0, tuft = 0, remaining = 0;
    for (let i = 0; i < samples.length; i++) {
      if (--remaining <= 0) {
        remaining = rate * (wiping ? .012 + .025 * Math.random() : .003 + .011 * Math.random());
        tuft = .35 + .65 * Math.random();
      }
      grain += (Math.random() * 2 - 1 - grain) * fiber;
      samples[i] = grain * ((wiping ? .07 : .18) + tuft);
      tuft *= release;
    }
  }

  // A felt nib compresses on landing. Most of the impact is gone in 15 ms,
  // with just a trace of the pane's higher resonance behind it.
  function tapBuffer(context) {
    if (taps.has(context)) return taps.get(context);
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, Math.ceil(.052 * rate), rate);
    const samples = buffer.getChannelData(0);
    const smoothing = 1 - Math.exp(-2 * Math.PI * 950 / rate);
    let grain = 0;
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate, phase = 2 * Math.PI * t;
      grain += (Math.random() * 2 - 1 - grain) * smoothing;
      samples[i] = (1 - Math.exp(-t / .0015)) * (
        (.78 * Math.sin(phase * 212) + .45 * grain) * Math.exp(-t / .0075)
        + .28 * Math.sin(phase * 463) * Math.exp(-t / .004)
        + .08 * Math.sin(phase * 1040) * Math.exp(-t / .003));
    }
    taps.set(context, buffer);
    return buffer;
  }

  function createFriction(context, wiping, clock = () => context.currentTime) {
    const tip = context.createBufferSource(), body = context.createBiquadFilter(), gain = context.createGain();
    const textures = wiping ? feltTextures : nibTextures;
    if (!textures.has(context)) {
      const rate = context.sampleRate;
      const buffer = context.createBuffer(1, Math.ceil(rate * 1.83), rate);
      fillFriction(buffer.getChannelData(0), rate, wiping);
      textures.set(context, buffer);
    }
    tip.buffer = textures.get(context);
    tip.loop = true;
    body.type = 'bandpass';
    body.frequency.value = wiping ? 710 : 1660;
    body.Q.value = .62;
    const impact = wiping ? null : context.createGain();
    impact?.connect(context.destination);
    gain.gain.value = 0;
    tip.connect(body).connect(gain).connect(context.destination);
    tip.start(context.currentTime, Math.random() * tip.buffer.duration);
    let contact, x, y, lastTime, lastTap = -Infinity, speed = 0, scale = 1;

    function move(id, nx, ny, pressure) {
      const t = clock();
      const landing = contact !== id;
      if (landing) {
        speed = 0;
        if (impact && t - lastTap > .018) {
          const tap = context.createBufferSource();
          tap.buffer = tapBuffer(context);
          tap.playbackRate.value = .90 + .18 * Math.random();
          // Closely spaced nib lifts in a letter have less time to strike hard.
          const travel = Math.min(1, (t - lastTap) / .085);
          impact.gain.setValueAtTime((.14 + .14 * pressure) * (.36 + .64 * travel), t);
          tap.connect(impact);
          tap.onended = () => tap.disconnect();
          tap.start(t);
          lastTap = t;
        }
      } else {
        const travelled = Math.hypot(nx - x, ny - y);
        if (travelled < .12) return;
        const dt = Math.max(.008, Math.min(.1, t - lastTime));
        speed += (Math.min(1600, travelled / dt) - speed) * (1 - Math.exp(-38 * dt));
      }
      contact = id; x = nx; y = ny; lastTime = t;
      if (landing && !wiping) return;
      const drag = Math.min(1, Math.log1p(speed / 90) / 2.8);
      const level = (wiping ? .075 + .14 * drag : .14 + .28 * drag) * (.64 + .56 * pressure);
      tip.playbackRate.setTargetAtTime(.94 + .12 * drag, t, .025);
      gain.gain.cancelScheduledValues(t);
      gain.gain.setTargetAtTime(level, t, wiping ? .014 : .006);
      // A stationary tool falls quiet even without another pointer event.
      gain.gain.setTargetAtTime(0, t + .035, wiping ? .013 : .011);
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
        if (contact == null) return;
        const t = Math.max(lastTime + .007, clock());
        gain.gain.cancelScheduledValues(t);
        gain.gain.setTargetAtTime(0, t, .009);
        contact = null;
      },
      stop() { tip.stop(); tip.disconnect(); body.disconnect(); gain.disconnect(); impact?.disconnect(); },
    };
  }

  window.createGlassNib = (context, clock) => createFriction(context, false, clock);
  const Context = window.AudioContext || window.webkitAudioContext;
  const toggle = document.getElementById('marker-sounds');
  if (!Context || !toggle) return;
  const preference = 'glass-marker-sounds';
  let enabled = true, context, pen, felt, retirement;
  try { enabled = localStorage.getItem(preference) !== 'off'; } catch {}
  toggle.checked = enabled;
  toggle.parentElement.hidden = false;

  function wake(gesture = false) {
    if (!enabled || document.hidden) return;
    try {
      context ??= new Context();
      // A fresh visit may require a tap. Never queue unheard strokes for later.
      if (gesture && context.state !== 'running') context.resume().catch(() => {});
    } catch { return; }
    if (context.state === 'running') return context;
  }
  function rest() {
    pen?.stop();
    felt?.stop();
    pen = felt = null;
    clearTimeout(retirement);
  }
  function contact(wiping = false) {
    const running = wake();
    if (running) {
      clearTimeout(retirement);
      retirement = setTimeout(rest, 900);
      if (wiping) return felt ??= createFriction(running, true);
      return pen ??= createFriction(running, false);
    }
  }
  window.GlassSound = {
    stroke(x, y, pressure) { contact()?.stroke(x, y, pressure); },
    wipe(x, y, pressure) { contact(true)?.stroke(x, y, pressure); },
    trace(path, distance, scale) { contact()?.trace(path, distance, scale); },
    lift() { pen?.lift(); felt?.lift(); },
  };
  function unlock() {
    if (enabled && (!context || context.state !== 'running')) wake(true);
  }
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
