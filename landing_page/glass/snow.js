(() => {
  'use strict';

  const turn = 2 * Math.PI;
  const density = { 71: .55, 73: .85, 75: 1.35, 77: .33, 85: .75, 86: 1.4 };

  function snowField(width, height, code, random = Math.random) {
    const flakes = [];
    let seconds = 0;

    function configure(w, h, nextCode) {
      for (const flake of flakes) {
        flake.x *= w / width;
        flake.y *= h / height;
      }
      width = w; height = h;
      const count = Math.min(1000, Math.round(w * h * (density[nextCode] ?? density[71]) / 1250));
      if (flakes.length > count) flakes.length = count;
      while (flakes.length < count) {
        // Many fine flakes beyond the window, a few soft aggregates very near the glass.
        const depth = .08 + .92 * random() ** 1.8;
        const near = depth > .963;
        flakes.push({
          x: random() * w, y: random() * h, depth,
          radius: (.6 + 2.6 * depth ** 1.4) * (.8 + random() * .5) * (near ? 1.75 : 1),
          speed: (23 + 103 * depth) * (.76 + .52 * random()),
          opacity: (.32 + .47 * depth) * (.72 + random() * .28) * (near ? .67 : 1),
          phase: random() * turn, frequency: .7 + 1.6 * random(), spin: (random() - .5) * 2.6,
          angle: random() * turn, shape: near ? 3 : Math.floor(random() * 3),
        });
      }
    }

    function advance(dt, wind) {
      seconds += dt;
      for (const p of flakes) {
        p.phase += dt * p.frequency;
        p.angle += dt * p.spin;
        const gust = .82 + .18 * Math.sin(.49 * seconds + p.y * .005);
        const flutter = Math.sin(p.phase);
        p.x += dt * ((2 + 15 * p.depth) * flutter - wind * (.65 + 3.2 * p.depth) * gust);
        p.y += dt * p.speed * (1 + .095 * Math.cos(p.phase));
        const edge = 2 * p.radius;
        if (p.y > height + edge) {
          p.y = -edge;
          p.x = random() * width;
        }
        if (p.x < -edge) p.x += width + 2 * edge;
        else if (p.x > width + edge) p.x -= width + 2 * edge;
      }
    }

    configure(width, height, code);
    return { flakes, configure, advance };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { snowField };
    return;
  }

  const canvas = document.querySelector('.falling-snow');
  if (!canvas) return;
  const root = document.documentElement;
  const pane = canvas.parentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const windNote = document.getElementById('boulder-wind');
  const tile = 32;
  let ctx, grains, field, width, height, code, wind, night, timer, last;

  // Unresolved clumps of snow, with an irregular bright core and a feathered edge.
  // The nearest, defocused grain is broader and has lower contrast.
  function makeGrains() {
    const atlas = document.createElement('canvas');
    atlas.width = tile * 4; atlas.height = tile;
    const brush = atlas.getContext('2d');
    const pixels = brush.createImageData(atlas.width, tile);
    for (let y = 0; y < tile; y++) {
      for (let x = 0; x < atlas.width; x++) {
        const shape = Math.floor(x / tile);
        const u = (x % tile + .5) * 2 / tile - 1, v = (y + .5) * 2 / tile - 1;
        const az = Math.atan2(v, u);
        const outline = 1 + .13 * Math.sin(3 * az + shape) + .07 * Math.cos(2 * az - shape);
        const distance = Math.hypot(u * (shape === 3 ? 1 : 1.18), v) / outline;
        const density = Math.max(0, Math.min(1, (1 - distance) * (shape === 3 ? 1.35 : 3.4)));
        const i = (y * atlas.width + x) * 4;
        pixels.data[i] = 221 + 34 * density;
        pixels.data[i + 1] = 231 + 24 * density;
        pixels.data[i + 2] = 245 + 10 * density;
        pixels.data[i + 3] = 255 * density * density * (3 - 2 * density);
      }
    }
    brush.putImageData(pixels, 0, 0);
    return atlas;
  }

  function draw() {
    const sx = canvas.width / width, sy = canvas.height / height;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const light = 1 - .5 * night;
    for (const p of field.flakes) {
      const c = Math.cos(p.angle), s = Math.sin(p.angle);
      const r = p.radius * (code === 77 ? .64 : 1);
      const breadth = r * (.77 + .23 * Math.cos(p.phase));
      ctx.setTransform(sx * c, sy * s, -sx * s, sy * c, sx * p.x, sy * p.y);
      ctx.globalAlpha = p.opacity * light;
      ctx.drawImage(grains, p.shape * tile, 0, tile, tile, -breadth, -r, 2 * breadth, 2 * r);
    }
  }

  function tick() {
    timer = 0;
    if (document.hidden || still.matches || !field) return;
    const now = performance.now();
    field.advance(Math.min(.12, (now - last) / 1000), wind);
    draw();
    last = now;
    timer = setTimeout(tick, 1000 / 30);
  }

  function sync() {
    if (root.dataset.weather !== 'snow' || document.hidden) {
      clearTimeout(timer);
      timer = 0;
      if (field && root.dataset.weather !== 'snow') {
        field = null;
        canvas.width = canvas.height = 0;
      }
      return;
    }
    const w = pane.clientWidth, h = pane.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2400000 / (w * h)));
    const bw = Math.round(w * scale), bh = Math.round(h * scale);
    const nextCode = Number(root.dataset.weatherCode);
    const nextNight = Number(root.style.getPropertyValue('--night'));
    wind = Math.min(60, parseFloat(windNote.textContent) || 0);
    const changed = !field || w !== width || h !== height || code !== nextCode;
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw; canvas.height = bh;
      ctx = canvas.getContext('2d');
    }
    if (!ctx) return;
    if (changed) {
      width = w; height = h; code = nextCode;
      grains ??= makeGrains();
      if (field) field.configure(w, h, code);
      else field = snowField(w, h, code);
    }
    const relight = nextNight !== night;
    night = nextNight;
    if (changed || relight || !timer) draw();
    if (still.matches) {
      clearTimeout(timer);
      timer = 0;
    } else if (!timer) {
      last = performance.now();
      timer = setTimeout(tick, 1000 / 30);
    }
  }

  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-weather', 'data-weather-code', 'style'] });
  new ResizeObserver(sync).observe(pane);
  still.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  sync();
})();
