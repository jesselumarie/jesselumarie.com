// The calendar and solar phase come from the same Boulder instant as the sky.
(() => {
  'use strict';

  function sighting(month, day, light) {
    if (month === 10 && day === 31) {
      if (light === 'day') return 'witch';
      if (light === 'night') return 'visitor';
    }
    if (month === 12 && (day === 24 || day === 25)) return 'sleigh';
    return null;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { sighting };
    return;
  }

  const sky = document.querySelector('.scenery');
  const glass = document.querySelector('.glass-surface');
  const still = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  let season, active, preview, sun, direct, image, canvas, timer, frame;
  let restoreLight;

  function clear() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    canvas?.remove();
    canvas = null;
    glass.classList.remove('visitor');
    restoreLight?.();
    restoreLight = null;
  }

  function schedule(first) {
    const wait = preview ? (first ? 2400 : 9000)
      : first ? 13000 + Math.random() * 20000 : 75000 + Math.random() * 90000;
    timer = setTimeout(show, wait);
  }

  function refresh(replay = false) {
    const next = document.hidden || (still.matches && !replay) ? null : season;
    clear();
    active = next;
    image = null;
    if (!active) return;
    if (active === 'visitor') {
      if (replay) {
        restoreLight = window.GlassRoom.lightsOut();
        visit();
      }
    } else if (replay) show();
    else schedule(true);
  }

  function visit() {
    // Wait for the room lamps to fade before the moonlit room becomes visible.
    timer = setTimeout(() => {
      glass.classList.add('visitor');
      timer = setTimeout(clear, 8000);
    }, 500);
  }

  function fly(ctx, elapsed, t, direction, altitude) {
    const w = sky.clientWidth, h = sky.clientHeight;
    const witch = active === 'witch';
    const span = Math.min(.28 * w, .21 * h, Math.max(.13 * w, .16 * h)) * (witch ? 1 : 2.1);
    // A shallow receding pass. Project both position and apparent size at
    // the same distance, and bank into the climb over the ridge.
    const z = 1 + .28 * t;
    const u = 1.28 * t / z;
    const x = (w + 1.4 * span) * u - .7 * span;
    const arc = Math.PI * (u + .08);
    const bob = elapsed * (witch ? 3.1 : 1.7);
    const y = h * (altitude + .105 * Math.sin(arc) + .006 * Math.sin(bob));
    const pitch = .33 * Math.cos(arc) * h / (w + 1.4 * span);
    const tw = image.naturalWidth / 6, th = image.naturalHeight / 4;
    const scale = 1.13 * span / tw / z;
    const {width, height} = canvas;
    const left = (direction > 0 ? x : w - x) - width / 2;
    canvas.style.transform = `translate3d(${left}px, ${y - height / 2}px, 0) scale(${scale})`;
    const index = Math.floor(elapsed * (witch ? 20 : 24)) % 24;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(direction, 1);
    ctx.rotate(Math.atan(pitch) * .64 + .018 * Math.cos(bob));
    ctx.translate(-tw / 2, -th / 2);
    ctx.drawImage(image, index % 6 * tw, Math.floor(index / 6) * th, tw, th, 0, 0, tw, th);

    // Let the local sky show through with optical distance. Shade the lit
    // side of the model as the western sun sets and moonlight takes over.
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = '#111f35';
    ctx.globalAlpha = (.14 + .17 * (1 - direct) + .24 * sun.westGlow) * (1 - sun.night)
      + sun.night * (.59 - .16 * sun.moonlight * direct);
    ctx.fillRect(0, 0, tw, th);
    ctx.fillStyle = '#f59759';
    ctx.globalAlpha = .14 * sun.lowSun * direct;
    ctx.fillRect(0, 0, tw, th);
    if (!witch && sun.twilight > 0) {
      // Projected center of the small brass lantern on the sleigh.
      const glow = ctx.createRadialGradient(155, 114, 0, 155, 114, 28);
      glow.addColorStop(0, '#fff5b7');
      glow.addColorStop(.13, '#ffce78ce');
      glow.addColorStop(.32, '#ff972b42');
      glow.addColorStop(1, '#ff7e1900');
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = sun.twilight * (.5 + .5 * sun.night);
      ctx.fillStyle = glow;
      ctx.fillRect(127, 86, 56, 56);
    }
    ctx.restore();
    canvas.style.opacity = 1 - (.14 - .09 * sun.night) * z - .055 * (1 - direct);
  }

  async function show() {
    if (!image) {
      image = new Image();
      image.src = '/glass/' + active + '.webp';
    }
    const atlas = image;
    const tile = document.createElement('canvas');
    canvas = tile;
    try { await atlas.decode(); } catch {
      if (tile === canvas) image = null;
      return;
    }
    if (tile !== canvas) return; // The date or switch changed during decode.
    const w = atlas.naturalWidth / 6, h = atlas.naturalHeight / 4;
    const pad = Math.ceil(w * .16);
    canvas.className = active;
    canvas.width = w + 2 * pad;
    canvas.height = h + 2 * pad;
    const ctx = canvas.getContext('2d');
    const direction = Math.random() < .5 ? 1 : -1;
    const altitude = .445 + Math.random() * .045;
    const duration = (active === 'witch' ? 8 : 10) + Math.random() * 1.8;
    const start = performance.now();
    function animate(now) {
      const elapsed = Math.max(0, now - start) / 1000;
      if (elapsed >= duration) {
        clear();
        schedule(false);
        return;
      }
      fly(ctx, elapsed, elapsed / duration, direction, altitude);
      frame = requestAnimationFrame(animate);
    }
    sky.querySelector('.scenery-weather').before(canvas);
    if (still.matches) {
      fly(ctx, duration * .44, .44, direction, altitude);
      timer = setTimeout(clear, 10000);
    } else animate(start);
  }

  still.addEventListener('change', () => refresh());
  document.addEventListener('visibilitychange', () => refresh());
  window.GlassHolidays = {
    replay() { refresh(true); },
    update(month, day, lighting, transmission, simulating) {
      sun = lighting;
      direct = transmission;
      const next = sighting(month, day, sun.light);
      const backToLive = preview && !simulating;
      preview = simulating;
      if (next !== season || backToLive) {
        season = next;
        refresh();
      }
    },
    power(on) {
      if (active !== 'visitor') return;
      clear();
      if (!on && !still.matches) visit();
    },
  };
})();
