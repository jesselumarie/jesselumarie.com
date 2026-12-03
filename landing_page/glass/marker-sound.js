(() => {
  const nibTextures = new WeakMap(), feltTextures = new WeakMap();

  // The marker tip alternates between sliding and briefly sticking to the glass.
  function fillNib(samples, rate) {
    let phase = 0, pitch = 640, target = pitch, slip = 0, grip = 0, remaining = 0, last = 0;
    for (let i = 0; i < samples.length; i++) {
      if (--remaining <= 0) {
        remaining = rate * (.018 + Math.random() * .058);
        target = 520 + 620 * Math.random();
        grip = Math.random() ** 3;
      }
      pitch += (target - pitch) * (110 / rate);
      slip += (grip - slip) * (170 / rate);
      const grain = Math.random() * 2 - 1;
      phase = (phase + pitch * (1 + .12 * grain) / rate) % 1;
      const angle = phase * Math.PI * 2;
      const chatter = Math.sin(angle) + .34 * Math.sin(2 * angle) + .17 * Math.sin(3 * angle);
      samples[i] = .46 * (grain + .35 * last) * (.63 + .37 * slip) + .48 * slip * chatter;
      last = grain;
    }
  }

  // A broad felt pad brushes the glass in uneven tufts. Smooth the individual
  // fibers and vary their density over the swipe to give the rub its soft grain.
  function fillFelt(samples, rate) {
    const fiber = 1 - Math.exp(-2 * Math.PI * 1850 / rate);
    const tuft = 1 - Math.exp(-170 / rate);
    let grain = 0, density = .7, target = density, remaining = 0;
    for (let i = 0; i < samples.length; i++) {
      if (--remaining <= 0) {
        remaining = rate * (.012 + Math.random() * .047);
        target = .40 + .60 * Math.random();
      }
      density += (target - density) * tuft;
      grain += (Math.random() * 2 - 1 - grain) * fiber;
      samples[i] = 1.9 * grain * density;
    }
  }

  function createFriction(context, wiping, clock = () => context.currentTime) {
    const tip = context.createBufferSource(), body = context.createBiquadFilter(), gain = context.createGain();
    const textures = wiping ? feltTextures : nibTextures;
    if (!textures.has(context)) {
      const rate = context.sampleRate;
      const buffer = context.createBuffer(1, Math.ceil(rate * 1.83), rate);
      const fill = wiping ? fillFelt : fillNib;
      fill(buffer.getChannelData(0), rate);
      textures.set(context, buffer);
    }
    tip.buffer = textures.get(context);
    tip.loop = true;
    body.type = 'bandpass';
    body.frequency.value = wiping ? 650 : 1800;
    body.Q.value = .76;
    gain.gain.value = 0;
    tip.connect(body).connect(gain).connect(context.destination);
    tip.start(context.currentTime, Math.random() * tip.buffer.duration);
    let contact, x, y, lastTime, speed = 0, scale = 1;

    function move(id, nx, ny, pressure) {
      const t = clock();
      if (contact !== id) speed = 90;
      else {
        const travelled = Math.hypot(nx - x, ny - y);
        if (travelled < .12) return;
        const dt = Math.max(.008, Math.min(.1, t - lastTime));
        speed += (Math.min(1600, travelled / dt) - speed) * (1 - Math.exp(-38 * dt));
      }
      contact = id; x = nx; y = ny; lastTime = t;
      const drag = Math.min(1, Math.log1p(speed / 90) / 2.8);
      const level = (wiping ? .08 + .48 * drag : .16 + .46 * drag) * (.57 + .65 * pressure);
      const frequency = wiping ? 420 + 810 * drag + 160 * pressure : 1050 + 1300 * drag + 320 * pressure;
      body.frequency.setTargetAtTime(frequency, t, .018);
      tip.playbackRate.setTargetAtTime(.72 + .54 * drag + .13 * pressure, t, .028);
      gain.gain.cancelScheduledValues(t);
      gain.gain.setTargetAtTime(level, t, wiping ? .014 : .006);
      // A stationary tool falls quiet even without another pointer event.
      gain.gain.setTargetAtTime(0, t + .048, wiping ? .022 : .013);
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
      stop() { tip.stop(); tip.disconnect(); body.disconnect(); gain.disconnect(); },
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
