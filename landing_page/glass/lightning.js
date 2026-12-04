(() => {
  'use strict';

  function discharge(width, height, visible, random = Math.random) {
    const x = (.18 + .64 * random()) * width;
    const y = (.32 + .22 * random()) * height;
    const channels = [];
    if (visible) {
      // Displace each segment's midpoint at successively smaller scales. The
      // coarse bends survive the fine kinks, like a distant stepped leader.
      function channel(start, end, depth) {
        let points = [start, end];
        for (let i = 0; i < depth; i++) {
          const next = [points[0]];
          for (let j = 1; j < points.length; j++) {
            const [ax, ay] = points[j - 1], [bx, by] = points[j];
            const shift = (random() - .5) * .48;
            next.push([(ax + bx) / 2 + (by - ay) * shift, (ay + by) / 2 - (bx - ax) * shift], points[j]);
          }
          points = next;
        }
        return points;
      }
      const lean = Math.min(width * .27, height * .26) * (random() - .5);
      const main = channel([x, y], [x + lean, height], 6);
      channels.push(main);
      const count = 2 + Math.floor(2 * random());
      for (let i = 0; i < count; i++) {
        const start = main[7 + Math.floor(random() * 28)];
        const length = (.12 + random() * .14) * (height - y);
        const spread = length * (.38 + .58 * random()) * (random() < .5 ? -1 : 1);
        channels.push(channel(start, [start[0] + spread, start[1] + length], 4));
      }
    }
    return { x, y, channels };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { discharge };
    return;
  }

  const canvas = document.querySelector('.storm-lightning');
  if (!canvas) return;
  const room = document.querySelector('.window');
  const tools = document.querySelector('.sill-tools');
  const root = document.documentElement;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let timer, flash;

  function strike(first) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2200000 / (w * h)));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    const { x, y, channels } = discharge(w, h, first || Math.random() < .58);

    // A buried discharge lights a broad patch of cloud from within. The ridge
    // is painted above this layer, obscuring any channel as it reaches rock.
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(Math.min(w * .54, h * .65), h * .26);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, 'rgba(220,225,255,.55)');
    glow.addColorStop(.24, 'rgba(183,193,235,.37)');
    glow.addColorStop(1, 'rgba(127,145,196,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();

    ctx.lineJoin = ctx.lineCap = 'round';
    channels.forEach((points, i) => {
      const [sx, sy] = points[0], [ex, ey] = points.at(-1);
      const light = ctx.createLinearGradient(sx, sy, ex, ey);
      light.addColorStop(0, i ? 'rgba(207,218,255,.55)' : 'rgba(210,225,255,0)');
      light.addColorStop(.18, i ? 'rgba(213,223,255,.61)' : 'rgba(239,241,255,.96)');
      light.addColorStop(1, i ? 'rgba(205,218,255,0)' : 'rgba(226,236,255,.79)');
      ctx.strokeStyle = light;
      ctx.lineWidth = i ? .68 : 1.35;
      ctx.shadowColor = 'rgba(208,220,255,.85)';
      ctx.shadowBlur = i ? 2 : 5;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      for (let j = 1; j < points.length; j++) ctx.lineTo(...points[j]);
      ctx.stroke();
    });
    // Both the visible sky and the shadows on the ledge inherit this single pulse.
    const pane = canvas.getBoundingClientRect();
    const sill = tools.getBoundingClientRect();
    const dx = sill.left + sill.width / 2 - (pane.left + x);
    const dy = sill.top + sill.height / 2 - (pane.top + y);
    room.style.setProperty('--flash-shadow-x', (dx / Math.hypot(dx, dy)).toFixed(3));
    flash = room.animate([
      { '--sill-flash': 0 }, { '--sill-flash': .96, offset: .09 }, { '--sill-flash': .45, offset: .28 },
      { '--sill-flash': .14, offset: .56 }, { '--sill-flash': 0 },
    ], { duration: 710 + Math.random() * 300, easing: 'linear' });
  }

  const active = () => root.dataset.weather === 'storm' && !document.hidden && !reducedMotion.matches;
  function schedule(first) {
    const delay = first ? 900 + Math.random() * 900 : 6500 + Math.random() * 13000;
    timer = setTimeout(() => {
      timer = undefined;
      if (active()) {
        strike(first);
        schedule(false);
      }
    }, delay);
  }

  function sync() {
    if (active()) {
      if (!timer) schedule(true);
    } else {
      clearTimeout(timer);
      timer = undefined;
      flash?.cancel();
      flash = undefined;
      if (canvas.width) canvas.width = canvas.height = 0;
    }
  }

  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-weather'] });
  reducedMotion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  sync();
})();
