// The calendar and solar phase come from the same Boulder instant as the sky.
(() => {
  'use strict';

  function sighting(month, day, light, preview = false) {
    if (month === 10 && day === 31) {
      if (light === 'night') return 'visitor';
      if (light === 'day' || preview) return 'witch';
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
  let restoreLight, redrawStill;

  function clear() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    canvas?.remove();
    canvas = null;
    redrawStill = null;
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
    const span = Math.min(.105 * w, .078 * h, Math.max(.048 * w, .061 * h)) * (witch ? 1 : 2.1);
    // A distant pass over the foothills has little change in apparent
    // size. Project position, scale and the tangent of the same arc.
    const z = 1 + .08 * t;
    const u = 1.08 * t / z;
    const x = w / 2 + direction * (w + 1.4 * span) * (u - .5);
    const arc = Math.PI * (u + .08);
    const bob = elapsed * (witch ? 3.1 : 1.7);
    const y = h * (altitude + .05 * Math.sin(arc) + .0016 * Math.sin(bob));
    const pitch = .05 * Math.PI * Math.cos(arc) * h / (w + 1.4 * span);
    const tw = image.naturalWidth / 6, th = image.naturalHeight / 4;
    const scale = 1.04 * span / tw / z;
    // Filter the reins and broom down to screen pixels here. Leaving the
    // entire reduction to a CSS transform makes thin lines flicker.
    const density = 2;
    const width = Math.ceil(span * 1.2 * density);
    const height = Math.ceil(span * (th / tw + .2) * density);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      ctx.imageSmoothingQuality = 'high';
    }
    canvas.style.transform = `translate3d(${x - width / 2}px, ${y - height / 2}px, 0) scale(${1 / density})`;
    const index = Math.floor(elapsed * (witch ? 20 : 24)) % 24;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(direction * scale * density, scale * density);
    ctx.rotate(Math.atan(pitch) * .64 + .007 * Math.cos(bob));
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
    window.GlassLandscape?.veil?.(ctx, x, y, w, h, density);
    canvas.style.opacity = 1 - (.29 - .16 * sun.night) * z - .1 * (1 - direct);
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
      if (tile === canvas) image = canvas = null;
      return;
    }
    if (tile !== canvas) return; // The date or switch changed during decode.
    canvas.className = active;
    const ctx = canvas.getContext('2d');
    const direction = Math.random() < .5 ? 1 : -1;
    const altitude = .515 + Math.random() * .05;
    const duration = (active === 'witch' ? 13 : 15) + Math.random() * 1.8;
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
      redrawStill = () => fly(ctx, duration * .44, .44, direction, altitude);
      redrawStill();
      timer = setTimeout(clear, 10000);
    } else animate(start);
  }

  still.addEventListener('change', () => refresh());
  document.addEventListener('visibilitychange', () => refresh());
  window.GlassHolidays = {
    replay() { refresh(true); },
    previewDate(restart = false) {
      // Scrubbing the clock should change the lighting without restarting
      // a crossing or the eye's adaptation to the dark on every input.
      if (!preview || !season) return;
      if (restart || (!canvas && !restoreLight && !glass.classList.contains('visitor'))) refresh(true);
    },
    update(month, day, lighting, transmission, simulating) {
      sun = lighting;
      direct = transmission;
      const next = sighting(month, day, sun.light, simulating);
      const backToLive = preview && !simulating;
      preview = simulating;
      if (next !== season || backToLive) {
        season = next;
        refresh();
      } else redrawStill?.();
    },
    power(on) {
      if (active !== 'visitor') return;
      clear();
      if (!on && !still.matches) visit();
    },
  };
})();
