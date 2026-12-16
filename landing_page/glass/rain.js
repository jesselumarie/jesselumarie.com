(() => {
  'use strict';

  const joinDuration = .46;

  function rainField(width, height, strength, random = Math.random) {
    const field = { drops: [], tracks: [], moving: false, advance, configure };
    const capacity = () => Math.min(1800, Math.round(60 + width * height * strength / 440));
    const channels = new Map(), cell = 32;
    let stride = Math.ceil(width / cell) + 4;
    let untilArrival = 0;

    function pinned(x, y, r, grip, spread, feed) {
      return { x, y, r, grip, spread, feed, speed: 0, markX: x, markY: y,
        slope: 0, nextSlope: (random() - .5) * .36, runLeft: grip * 2, hold: 0,
        aspect: .82 + random() * .29, shape: Math.floor(random() * 4) };
    }

    function bead(established) {
      const grip = 3.2 + random() * 2.8;
      const r = established ? Math.min(grip * .96, .60 + random() ** 3.2 * (1.8 + 4 * strength))
        : .16 + random() * .17;
      // Rain hits the entire pane. The top glazing bead supplies an extra trickle along its edge.
      const y = random() * height * (!established && random() < .16 ? .10 : 1);
      const x = random() * width;
      return pinned(x, y, r, grip, established ? r : .85 + random() ** 1.3 * (1.2 + 2 * strength),
        .009 + random() ** 2.5 * .082);
    }

    function arrive() {
      const drop = bead(false);
      field.drops.push(drop);
      if (drop.spread < 1.55 || random() > .24 + .47 * strength) return;
      // A hard impact flattens in an instant. A few lobes separate from the
      // spreading rim, skid a short distance and stick as individual lenses.
      drop.impactAge = 0;
      drop.r = drop.spread * (1.08 + .68 * random() ** 2);
      const count = Math.min(capacity() - field.drops.length, 2 + Math.floor(random() * 4));
      const phase = random() * 2 * Math.PI;
      for (let i = 0; i < count; i++) {
        const angle = phase + (i + random() * .8) * 2 * Math.PI / count;
        const dx = Math.cos(angle), dy = Math.sin(angle);
        const r = drop.r * (.23 + .19 * random());
        const grain = pinned(drop.x + dx * drop.r, drop.y + dy * drop.r, r, drop.grip, 0, 0);
        const speed = (32 + 90 * random()) * Math.sqrt(drop.r);
        grain.flight = { x: speed * dx, y: speed * dy + 12, left: .17 + .10 * random() };
        grain.evaporation = .012 + .018 * random();
        field.drops.push(grain);
        drop.r = Math.cbrt(drop.r ** 3 - r ** 3);
      }
      drop.spread = drop.r;
    }

    const seedCount = Math.round(capacity() * .63);
    for (let i = 0; i < seedCount; i++) field.drops.push(bead(true));
    // On opening a wet window, a few beads have already accumulated enough water to run.
    const mature = Math.ceil(seedCount * strength / 175);
    for (let i = 0; i < mature; i++) {
      const drop = field.drops[i];
      drop.r = drop.grip * (1.06 + random() * .18);
      if (!i) drop.y = drop.markY = (.87 + random() * .10) * height;
    }

    function configure(w, h, level) {
      if (w !== width || h !== height) {
        for (const drop of field.drops) {
          drop.x *= w / width; drop.markX *= w / width;
          drop.y *= h / height; drop.markY *= h / height;
          if (drop.join) { drop.join.dx *= w / width; drop.join.dy *= h / height; }
        }
        field.tracks = [];
        channels.clear();
        stride = Math.ceil(w / cell) + 4;
      }
      width = w; height = h; strength = level;
    }

    // A narrow film detaches at the receding contact line. Occasionally a neck pinches off
    // and leaves a small spherical cap made from the runner's own water.
    function leaveFilm(drop) {
      if (drop.r < 3.9) { drop.markX = drop.x; drop.markY = drop.y; return; }
      const gap = drop.r * (drop.aspect + .95);
      const endY = drop.y - gap;
      if (endY - drop.markY < Math.min(8, Math.max(4, drop.r * .85))) return;
      const endX = Math.max(0, Math.min(width, drop.x - gap * drop.slope));
      const duration = 15 + Math.min(9, drop.r * 1.25);
      const key = Math.floor((endY + drop.markY) / (2 * cell)) * stride
        + Math.floor((endX + drop.markX) / (2 * cell));
      if (drop.shedIn == null) drop.shedIn = drop.shedSpacing = drop.r * (1.5 + 2 * random());
      const length = endY - drop.markY;
      // The shallow neck breaks into patches and pearls. Clear stretches still
      // guide the next runner even where almost no optical film is visible.
      const phase = Math.max(0, (drop.shedIn - length / 2) / drop.shedSpacing);
      const gloss = .68 * Math.sin(Math.PI * phase) ** 6;
      const mark = { x: drop.markX, y: drop.markY, endX, endY, r: drop.r, source: drop,
        key, duration, life: duration, wet: 1, gloss };
      field.tracks.push(mark);
      if (!channels.has(key)) channels.set(key, new Set());
      channels.get(key).add(mark);
      drop.shedIn -= length;
      drop.markX = endX; drop.markY = endY;
      if (drop.shedIn > 0) return;
      drop.shedIn = drop.shedSpacing = drop.r * (1.7 + 4.4 * random() ** 1.4);
      if (field.drops.length >= capacity()) return;
      const r = .52 + random() ** 1.4 * Math.min(.87, drop.r * .15);
      const pearl = pinned(endX + (random() - .5) * drop.r * .48, endY, r, drop.grip, 0, 0);
      pearl.evaporation = .024 + .018 * random();
      field.drops.push(pearl);
      drop.r = Math.cbrt(drop.r ** 3 - r ** 3);
    }

    // A drop touching still-wet glass needs less force to spread along it. Sample just
    // ahead of its downhill edge; a track behind it cannot pull it backwards.
    function wetSlope(drop) {
      const y = drop.y + Math.min(7, drop.r), x = drop.x;
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      let best = 0, slope = drop.nextSlope;
      for (let row = cy - 1; row <= cy + 1; row++) {
        for (let col = cx - 1; col <= cx + 1; col++) {
          const marks = channels.get(row * stride + col);
          if (!marks) continue;
          for (const mark of marks) {
            if (mark.source === drop || y < mark.y || y > mark.endY) continue;
            const tangent = (mark.endX - mark.x) / (mark.endY - mark.y);
            const dx = mark.x + (drop.y - mark.y) * tangent - x;
            const reach = 2 + drop.r + mark.r * .38;
            const pull = (1 - (dx / reach) ** 2) * Math.min(1, mark.wet * 1.3);
            if (pull <= best) continue;
            best = pull;
            const aim = Math.max(-.78, Math.min(.78, tangent + dx / 8));
            slope = drop.nextSlope + (aim - drop.nextSlope) * pull;
          }
        }
      }
      return slope;
    }

    function dryFilm(dt) {
      const limit = Math.min(2200, capacity() * 2), spare = limit - field.tracks.length;
      field.tracks = field.tracks.filter((mark, i) => {
        mark.life -= dt;
        if (mark.life > 0 && spare + i >= 0) {
          // If sustained heavy rain fills the track budget, taper the oldest film out first.
          mark.wet = Math.min(mark.wet, mark.life / (mark.duration * .88), (1 + spare + i) / (limit * .18));
          return true;
        }
        const bucket = channels.get(mark.key);
        bucket.delete(mark);
        if (!bucket.size) channels.delete(mark.key);
        return false;
      });
    }

    function coalesce() {
      // Only beads in the same or adjacent patches of glass can touch.
      const cell = 32, stride = Math.ceil(width / cell) + 2, grid = new Map();
      for (const drop of field.drops) {
        if (drop.flight) continue;
        const x = Math.floor(drop.x / cell), y = Math.floor(drop.y / cell);
        for (let row = y - 1; row <= y + 1 && !drop.merged; row++) {
          for (let col = x - 1; col <= x + 1 && !drop.merged; col++) {
            const neighbors = grid.get(row * stride + col);
            if (!neighbors) continue;
            for (const other of neighbors) {
              const dx = drop.x - other.x, dy = (drop.y - other.y) * .85;
              if (other.merged || dx * dx + dy * dy > (.87 * (drop.r + other.r)) ** 2) continue;
              const survivor = drop.r >= other.r ? drop : other;
              const absorbed = survivor === drop ? other : drop;
              const donor = absorbed.r ** 3, core = survivor.r ** 3, volume = core + donor;
              const previous = survivor.join;
              // A simultaneous speck adds its water without interrupting a larger, visible neck.
              if (absorbed.r >= .6 && (!previous ||
                donor > core * previous.fraction * (1 - previous.age / joinDuration) ** 3)) {
                survivor.join = { age: 0, dx: absorbed.x - survivor.x, dy: absorbed.y - survivor.y,
                  fraction: donor / volume, aspect: absorbed.aspect + Math.min(.13, absorbed.speed * .004),
                  shape: absorbed.shape };
                field.moving = true;
              } else if (previous) {
                previous.fraction *= core / volume;
              }
              survivor.r = Math.cbrt(volume);
              if (survivor.evaporation && !absorbed.evaporation) {
                survivor.evaporation = 0;
                survivor.spread = absorbed.spread;
                survivor.feed = absorbed.feed;
              }
              survivor.speed = Math.max(survivor.speed, absorbed.speed);
              survivor.hold *= core / volume;
              absorbed.merged = true;
              if (drop.merged) break;
            }
          }
        }
        if (!drop.merged) {
          const key = y * stride + x;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(drop);
        }
      }
    }

    function advance(dt) {
      const rate = Math.max(.45, width * height / 1e6 * (2 + 7.5 * strength));
      untilArrival -= dt * rate;
      while (untilArrival <= 0) {
        if (field.drops.length < capacity()) arrive();
        untilArrival += -Math.log(Math.max(.00001, 1 - random())) + .015;
      }

      field.moving = false;
      // New pearls first enter the simulation on the next step.
      const count = field.drops.length;
      for (let i = 0; i < count; i++) {
        const drop = field.drops[i];
        if (drop.impactAge != null) {
          drop.impactAge += dt;
          if (drop.impactAge >= .28) drop.impactAge = null;
        }
        if (drop.flight) {
          const skid = drop.flight, step = Math.min(dt, skid.left);
          const drag = Math.exp(-12 * step);
          drop.x += skid.x * (1 - drag) / 12;
          drop.y += skid.y * (1 - drag) / 12;
          skid.x *= drag; skid.y *= drag;
          skid.left -= step;
          if (skid.left <= 0) drop.flight = null;
          field.moving = true;
          continue;
        }
        if (drop.join) {
          drop.join.age += dt;
          if (drop.join.age >= joinDuration) drop.join = null;
          else field.moving = true;
        }
        // Incoming water spreads for several seconds, then the pinned bead keeps collecting rain.
        drop.r += Math.max(0, drop.spread - drop.r) * (1 - Math.exp(-.53 * dt)) + dt * drop.feed * strength;
        if (drop.evaporation) drop.r = Math.max(.1, drop.r - drop.evaporation * dt);
        if (!drop.speed && drop.r < drop.grip) continue;
        if (!drop.speed) { drop.markX = drop.x; drop.markY = drop.y; }
        const load = drop.r / drop.grip;
        // A contact line catches on a patch of glass. Heavier beads release sooner
        // and take longer runs; each release can wet a different path sideways.
        if (drop.runLeft <= 0) {
          drop.hold = (.12 + 1.15 * random() ** 1.6) / load;
          drop.runLeft = drop.r * (.7 + 3.3 * random() ** 1.4);
          drop.nextSlope = (random() - .5) * .44 / Math.sqrt(load);
        }
        const caught = drop.hold > 0;
        drop.hold = Math.max(0, drop.hold - dt);
        const target = caught ? 0 : Math.min(48, 7 + 36 * Math.max(0, load - .96));
        const previousSpeed = drop.speed;
        drop.speed += (target - drop.speed) * (1 - Math.exp(-(caught ? 14 : 4.5) * dt));
        const distance = .5 * (previousSpeed + drop.speed) * dt;
        drop.runLeft -= distance;
        drop.slope += (wetSlope(drop) - drop.slope) * (1 - Math.exp(-9 * dt));
        drop.y += distance;
        drop.x = Math.max(0, Math.min(width, drop.x + distance * drop.slope));
        leaveFilm(drop);
        field.moving = true;
      }
      dryFilm(dt);
      coalesce();
      field.drops = field.drops.filter(drop => !drop.merged && drop.r > .14 && drop.y - 1.9 * drop.r < height);
    }

    return field;
  }

  function fallingRain(width, height, strength, random = Math.random) {
    const streaks = [];
    let time = 0;

    function populate(p, entering) {
      // Nearby drops cross more of the view in one exposure than distant ones.
      const depth = random() ** 1.5;
      p.speed = (132 + 395 * depth) * (.79 + .38 * random());
      p.length = p.speed * (.013 + .015 * random()) * (.66 + .44 * strength);
      p.band = Math.min(2, Math.floor(depth * 3));
      p.phase = random() * 2 * Math.PI;
      p.drift = (random() - .5) * .10;
      p.x = random() * width;
      p.y = entering ? 0 : random() * height;
    }

    function configure(w, h, level) {
      for (const p of streaks) {
        p.x *= w / width;
        p.y *= h / height;
      }
      width = w; height = h; strength = level;
      const count = Math.min(800, Math.round(w * h * strength / 1420));
      if (streaks.length > count) streaks.length = count;
      while (streaks.length < count) {
        const p = {};
        populate(p, false);
        streaks.push(p);
      }
    }

    function advance(dt, wind) {
      time += dt;
      for (const p of streaks) {
        if (p.y - p.length > height) populate(p, true);
        // A gust moves through a patch of air. Individual drops respond differently.
        const gust = .82 + .18 * Math.sin(time * .9 + p.x * .005 + p.y * .003);
        p.lean = p.drift + .021 * Math.sin(p.phase + time * 2.1)
          - Math.min(60, wind) * .014 * gust * (1 + .12 * Math.cos(p.phase));
        p.x += p.speed * p.lean * dt;
        p.y += p.speed * dt;
        const margin = p.length + 1;
        if (p.x < -margin) p.x += width + 2 * margin;
        else if (p.x > width + margin) p.x -= width + 2 * margin;
      }
    }

    configure(width, height, strength);
    return { streaks, configure, advance };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { rainField, fallingRain };
    return;
  }

  const canvas = document.querySelector('.pane-rain');
  if (!canvas) return;
  const scene = canvas.closest('.scenery');
  const clouds = scene.querySelector('.scenery-clouds');
  const ridge = scene.querySelector('.scenery-ridge');
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const middleCloud = clouds.querySelector('.cloud-middle');
  const cloudPhotos = new Map();
  let ctx, atlas, film, deposits, depositBrush, newestMark, lastDepositPaint = -Infinity;
  let width, height, strength = 0, timer, lastFrame, lastSky, light;
  let field, air, wind;
  const clamp = value => Math.max(0, Math.min(1, value));
  const lightProperties = ['--night', '--twilight', '--sun-height', '--face-sun', '--west-glow', '--low-sun',
    '--high-cloud', '--mid-cloud', '--low-cloud', '--deep-night', '--moonlight'];
  const sunlight = () => lightProperties.map(name => Number(root.style.getPropertyValue(name)));

  // Droplets and the instant camera see the same sky and moving cloud banks.
  function paintSky(brush, css) {
    const sky = brush.createLinearGradient(0, 0, 0, brush.canvas.height);
    for (const [stop, name] of [[0, '--sky-top'], [.53, '--sky-mid'], [.94, '--sky-horizon']]) {
      sky.addColorStop(stop, css.getPropertyValue(name).trim());
    }
    brush.fillStyle = sky;
    brush.fillRect(0, 0, brush.canvas.width, brush.canvas.height);
  }
  function* cloudLayers() {
    for (const bank of [getComputedStyle(clouds, '::before'), middleCloud && getComputedStyle(middleCloud), getComputedStyle(clouds, '::after')]) {
      if (!bank || bank.display === 'none' || Number(bank.opacity) === 0) continue;
      const url = bank.backgroundImage.match(/^url\("(.+)"\)$/)?.[1];
      if (!url) continue;
      if (!cloudPhotos.has(url)) {
        const image = new Image();
        cloudPhotos.set(url, image);
        image.onload = () => { if (strength && !document.hidden) { makeLenses(); draw(); } };
        image.src = url;
      }
      yield [bank, cloudPhotos.get(url)];
    }
  }
  function paintClouds(brush, sx, sy) {
    const sample = brush.canvas;
    const cloudBounds = clouds.getBoundingClientRect();
    for (const [bank, photo] of cloudLayers()) {
      const [tileWidth, heightPercent] = bank.backgroundSize.split(' ');
      const span = parseFloat(tileWidth) * sx;
      if (!photo.naturalWidth || !(span > 0)) continue;
      const shift = new DOMMatrixReadOnly(bank.transform === 'none' ? undefined : bank.transform).m41 * sx;
      brush.filter = bank.filter;
      brush.globalAlpha = Number(bank.opacity);
      const layerHeight = cloudBounds.height * sy;
      const tileHeight = layerHeight * parseFloat(heightPercent) / 100;
      brush.fillStyle = bank.backgroundColor;
      brush.fillRect(0, 0, sample.width, layerHeight);
      for (let x = shift % span - span; x < sample.width; x += span) {
        brush.drawImage(photo, x, (layerHeight - tileHeight) / 2, span, tileHeight);
      }
    }
  }
  window.GlassBackdrop = {paintSky, paintClouds, cloudLayers};

  // A convex bead sees a wide, inverted portion of this field.
  function environment() {
    const sample = document.createElement('canvas');
    sample.width = 160;
    sample.height = 96;
    const brush = sample.getContext('2d', { willReadFrequently: true });
    const supportsFilters = typeof brush.filter === 'string';
    const sx = sample.width / width, sy = sample.height / height;
    const pane = scene.getBoundingClientRect();
    const css = getComputedStyle(scene);
    paintSky(brush, css);
    paintClouds(brush, sx, sy);
    brush.globalAlpha = 1;
    const photo = ridge.querySelector('img');
    if (photo?.naturalWidth) {
      const rect = photo.getBoundingClientRect();
      brush.filter = getComputedStyle(ridge).filter;
      brush.drawImage(photo, (rect.left - pane.left) * sx, (rect.top - pane.top) * sy,
        rect.width * sx, rect.height * sy);
    }
    if (!supportsFilters) {
      brush.globalAlpha = .78 * Number(root.style.getPropertyValue('--night'));
      brush.fillStyle = css.getPropertyValue('--sky-mid').trim();
      brush.fillRect(0, 0, sample.width, sample.height);
    }
    return brush.getImageData(0, 0, sample.width, sample.height);
  }

  // Bake the refraction, contact shadow and sky glint once per part of the window.
  // The animated pass only stamps these small lenses onto the glass.
  const tile = 30, columns = 6, rows = 5, shapes = 4;
  let view, shine;
  // The shallow film transmits the view through its middle. Its two curved shoulders
  // refract darker ground and brighter sky, sampled from this part of the window.
  function makeFilm() {
    film ??= document.createElement('canvas');
    film.width = columns * tile;
    film.height = rows * tile;
    const brush = film.getContext('2d');
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const x = Math.floor((col + .5) / columns * view.width);
        const y = (row + .5) / rows;
        const ground = (Math.round(clamp(y + .20) * (view.height - 1)) * view.width + x) * 4;
        const sky = (Math.round(clamp(y - .24) * (view.height - 1)) * view.width + x) * 4;
        const dark = [], light = [];
        for (let k = 0; k < 3; k++) {
          dark.push(Math.round(view.data[ground + k] * .56));
          const ambient = view.data[sky + k];
          light.push(Math.round(ambient + (255 - ambient) * shine * .56));
        }
        const gradient = brush.createLinearGradient(col * tile, 0, (col + 1) * tile, 0);
        gradient.addColorStop(0, 'transparent');
        gradient.addColorStop(.16, 'rgba(' + dark + ',.38)');
        gradient.addColorStop(.40, 'rgba(' + dark + ',.09)');
        gradient.addColorStop(.62, 'transparent');
        gradient.addColorStop(.81, 'rgba(' + light + ',.42)');
        gradient.addColorStop(1, 'transparent');
        brush.fillStyle = gradient;
        brush.fillRect(col * tile, row * tile, tile, tile);
      }
      const feather = brush.createLinearGradient(0, row * tile, 0, (row + 1) * tile);
      feather.addColorStop(0, 'transparent');
      feather.addColorStop(.28, '#fff');
      feather.addColorStop(.74, '#fff');
      feather.addColorStop(1, 'transparent');
      brush.save();
      brush.beginPath();
      brush.rect(0, row * tile, film.width, tile);
      brush.clip();
      brush.globalCompositeOperation = 'destination-in';
      brush.fillStyle = feather;
      brush.fillRect(0, row * tile, film.width, tile);
      brush.restore();
    }
  }

  function drawFilm(brush, x, y, endX, endY, radius, wet, gloss) {
    const heightPx = endY - y;
    if (heightPx < .1 || gloss < .025) return;
    const widthPx = radius * (.60 + wet);
    const col = Math.floor(clamp(x / width) * (columns - .001));
    const row = Math.floor(clamp(y / height) * (rows - .001));
    const sx = canvas.width / width, sy = canvas.height / height;
    brush.globalAlpha = wet * gloss;
    brush.setTransform(sx, 0, (endX - x) / heightPx * sx, sy, x * sx, y * sy);
    brush.drawImage(film, col * tile, row * tile, tile, tile, -widthPx / 2, 0, widthPx, heightPx);
  }

  // Deposited water stays put and takes seconds to thin. Append new strips immediately
  // and repaint the aged layer a few times a second; moving contact lines remain live.
  function drawDeposits() {
    const marks = field.tracks;
    let brush = ctx, start = 0;
    if (marks.length >= 96) {
      deposits ??= document.createElement('canvas');
      depositBrush ??= deposits.getContext('2d');
      brush = depositBrush;
      if (deposits.width !== canvas.width || deposits.height !== canvas.height) {
        deposits.width = canvas.width;
        deposits.height = canvas.height;
        lastDepositPaint = -Infinity;
      }
      const now = performance.now();
      if (now - lastDepositPaint < 280) {
        start = marks.length;
        while (start && marks[start - 1] !== newestMark) start--;
      }
      if (!start) {
        brush.setTransform(1, 0, 0, 1, 0, 0);
        brush.clearRect(0, 0, deposits.width, deposits.height);
        lastDepositPaint = now;
      }
      newestMark = marks.at(-1);
    } else {
      lastDepositPaint = -Infinity;
    }
    for (let i = start; i < marks.length; i++) {
      const m = marks[i];
      drawFilm(brush, m.x, m.y, m.endX, m.endY, m.r, m.wet, m.gloss);
    }
    if (brush !== ctx) {
      ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(deposits, 0, 0);
    }
  }

  function contour(u, v, shape) {
    const angle = Math.atan2(v, u);
    return Math.hypot(u, v) / (1 + .046 * Math.sin(3 * angle + shape) + .032 * Math.sin(5 * angle - shape * 1.7));
  }

  function shadePixel(data, target, u, v, radius, col, row, coverage) {
    const bend = .68 + .65 * radius * radius;
    const x = Math.round(clamp((col + .5) / columns - u * bend * .56) * (view.width - 1));
    const y = Math.round(clamp((row + .5) / rows - v * bend * .78) * (view.height - 1));
    const source = (y * view.width + x) * 4;
    const rim = Math.exp(-((radius - .89) ** 2) / .006);
    // The upper shoulder reflects the diffuse sky and the lower meniscus
    // concentrates a much narrower crescent of transmitted light.
    const crest = Math.exp(-((radius - .74) ** 2) / .011);
    const highlight = Math.min(1, crest * (.54 * clamp(-v - .32 * u) + .90 * clamp(v - .17 * u) ** 4)
      + Math.exp(-((u + .27) ** 2 / .02 + (v + .65) ** 2 / .013)));
    for (let k = 0; k < 3; k++) {
      const sample = view.data[source + k] * (1 - rim * .49);
      data[target + k] = sample + (255 - sample) * highlight * shine;
    }
    data[target + 3] = 226 * coverage;
  }

  function makeLenses() {
    view = environment();
    atlas ??= document.createElement('canvas');
    atlas.width = columns * shapes * tile;
    atlas.height = rows * tile;
    const brush = atlas.getContext('2d');
    const pixels = brush.createImageData(atlas.width, atlas.height);
    const night = Number(root.style.getPropertyValue('--night'));
    shine = .95 - .72 * night;
    makeFilm();
    lastDepositPaint = -Infinity;
    for (let py = 0; py < atlas.height; py++) {
      const row = Math.floor(py / tile);
      const v = ((py % tile + .5) / tile - .5) * 2.22;
      for (let px = 0; px < atlas.width; px++) {
        const cell = Math.floor(px / tile);
        const shape = cell % shapes, col = Math.floor(cell / shapes);
        const u = (((px % tile + .5) / tile - .5) * 2.22 + v * .035 * (shape - 1.5))
          / (1 + .11 * v);
        const radius = contour(u, v, shape);
        if (radius < 1.025) {
          shadePixel(pixels.data, (py * atlas.width + px) * 4, u, v, radius, col, row,
            clamp((1.025 - radius) * tile / 2));
        }
      }
    }
    brush.putImageData(pixels, 0, 0);
    lastSky = performance.now();
    light = sunlight();
  }

  // During contact the two spherical caps share one meniscus. Blend their signed distances
  // and surface normals at the neck so the ridge reflection and glints follow the water.
  const patchSize = 64;
  let patch, patchBrush, patchPixels;
  function drawJoin(drop, col, row, aspect) {
    if (!patch) {
      patch = document.createElement('canvas');
      patch.width = patch.height = patchSize;
      patchBrush = patch.getContext('2d');
      patchPixels = patchBrush.createImageData(patchSize, patchSize);
    }
    const { dx, dy, age, fraction, shape, aspect: donorAspect } = drop.join;
    const t = age / joinDuration;
    // Capillary flow draws the donor into the main cap; surface tension damps a small recoil.
    const remaining = (1 - t) ** 2 * (1 + 2 * t);
    const split = fraction * remaining ** 1.5;
    const main = drop.r * Math.cbrt(1 - split), lobe = drop.r * Math.cbrt(split);
    const pull = fraction * 2.2 * t * Math.exp(-5.5 * t) * (1 - t);
    const mx = dx * pull, my = dy * pull, lx = dx * remaining, ly = dy * remaining;
    const separation = Math.hypot(dx, dy) || 1, ax = dx / separation, ay = dy / separation;
    // Stretch along the impact and squeeze across it with equal-area axes.
    const stretch = 1 + .38 * Math.cbrt(fraction) * Math.sin(2.6 * Math.PI * t) * Math.exp(-3.6 * t) * (1 - t);
    const axisCorrection = 1 / stretch - stretch;
    const left = Math.floor(Math.min(mx - 1.34 * main, lx - 1.34 * lobe) - 1);
    const top = Math.floor(Math.min(my - 1.22 * main * aspect, ly - 1.22 * lobe * donorAspect) - 1);
    const w = Math.ceil(Math.max(mx + 1.34 * main, lx + 1.34 * lobe) - left + 1);
    const h = Math.ceil(Math.max(my + 1.22 * main * aspect, ly + 1.22 * lobe * donorAspect) - top + 1);
    const scale = Math.min(2.5, patchSize / Math.max(w, h));
    const pw = Math.min(patchSize, Math.ceil(w * scale)), ph = Math.min(patchSize, Math.ceil(h * scale));
    const neck = lobe * (.38 + .76 * (1 - remaining));
    const data = patchPixels.data;
    for (let py = 0; py < ph; py++) {
      const y = top + (py + .5) * h / ph;
      const vb = (y - ly) / (lobe * donorAspect);
      for (let px = 0; px < pw; px++) {
        const x = left + (px + .5) * w / pw, target = (py * patchSize + px) * 4;
        const along = ((x - mx) * ax + (y - my) * ay) * axisCorrection;
        const va = ((y - my) * stretch + along * ay) / (main * aspect);
        const ua = (((x - mx) * stretch + along * ax) / main + va * .035 * (drop.shape - 1.5)) / Math.max(.5, 1 + .11 * va);
        const ub = ((x - lx) / lobe + vb * .035 * (shape - 1.5)) / Math.max(.5, 1 + .11 * vb);
        const a = (contour(ua, va, drop.shape) - 1) * main;
        const b = (contour(ub, vb, shape) - 1) * lobe;
        const weight = clamp(.5 + (b - a) / (2 * neck));
        const distance = b + (a - b) * weight - neck * weight * (1 - weight);
        const coverage = clamp(.5 - distance * scale);
        if (coverage) {
          const r = Math.max(0, 1 + distance / (lobe + (main - lobe) * weight));
          shadePixel(data, target, ub + (ua - ub) * weight, vb + (va - vb) * weight, r, col, row, coverage);
        } else {
          data[target + 3] = 0;
        }
      }
    }
    patchBrush.putImageData(patchPixels, 0, 0, 0, 0, pw, ph);
    ctx.drawImage(patch, 0, 0, pw, ph, drop.x + left, drop.y + top, w, h);
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = 'round';
    // Three exposures at different depths, behind the water already on the pane.
    ctx.strokeStyle = '#e4edf3';
    for (let band = 0; band < 3; band++) {
      ctx.lineWidth = .55 + .32 * band;
      ctx.globalAlpha = (.14 + .055 * band) * (1 - .6 * light[0]);
      ctx.beginPath();
      for (const p of air.streaks) {
        if (p.band !== band) continue;
        ctx.moveTo(p.x - p.lean * p.length, p.y - p.length);
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    ctx.save();
    drawDeposits();
    ctx.restore();
    ctx.globalAlpha = 1;
    for (const drop of field.drops) {
      const col = Math.max(0, Math.min(columns - 1, Math.floor(drop.x / width * columns)));
      const row = Math.max(0, Math.min(rows - 1, Math.floor(drop.y / height * rows)));
      const aspect = drop.aspect + Math.min(.13, drop.speed * .004);
      if (drop.join && !still.matches) { drawJoin(drop, col, row, aspect); continue; }
      const spread = drop.impactAge == null ? 0 : (1 - drop.impactAge / .28) ** 3;
      const rx = drop.r * 1.11 * (1 + .64 * spread);
      const ry = drop.r * 1.11 * aspect * (1 - .18 * spread);
      ctx.drawImage(atlas, (col * shapes + drop.shape) * tile, row * tile, tile, tile,
        drop.x - rx, drop.y - ry, rx * 2, ry * 2);
    }
  }

  function update(now) {
    timer = 0;
    if (!strength || document.hidden || still.matches) return;
    if (now - lastFrame >= 1000 / 60 - 1) {
      if (now - lastSky > 5500) makeLenses();
      const dt = Math.min(.1, (now - lastFrame) / 1000);
      air.advance(dt, wind);
      field.advance(dt);
      draw();
      lastFrame = now;
    }
    timer = requestAnimationFrame(update);
  }

  function sync() {
    const wet = ['rain', 'storm'].includes(root.dataset.weather);
    if (!wet || document.hidden) {
      cancelAnimationFrame(timer);
      timer = 0;
      if (!wet && strength) {
        canvas.width = 0;
        canvas.height = 0;
        strength = 0;
        field = null;
        air = null;
        deposits = depositBrush = newestMark = null;
        lastDepositPaint = -Infinity;
      }
      return;
    }
    const code = Number(root.dataset.weatherCode);
    const intensity = code < 60 ? .24 : [65, 67, 82, 95, 96, 99].includes(code) ? 1
      : [63, 66, 81].includes(code) ? .75 : .56;
    const w = scene.clientWidth, h = scene.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2400000 / (w * h)));
    const sizeChanged = w !== width || h !== height ||
      canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale);
    const changed = intensity !== strength || sizeChanged;
    const mph = Number(root.style.getPropertyValue('--wind-mph'));
    const windChanged = wind !== mph;
    wind = mph;
    if (changed) {
      strength = intensity;
      width = w; height = h;
      canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
      ctx = canvas.getContext('2d');
      if (!ctx) { strength = 0; return; }
      ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      if (field) field.configure(w, h, strength);
      else field = rainField(w, h, strength);
      if (air) air.configure(w, h, strength);
      else air = fallingRain(w, h, strength);
    }
    const relight = changed || sunlight().some((value, i) => Math.abs(value - light[i]) > .045);
    if (relight) makeLenses();
    if (changed || windChanged) air.advance(0, wind);
    if (relight || windChanged || (still.matches && timer)) draw();
    if (still.matches) {
      cancelAnimationFrame(timer);
      timer = 0;
    } else if (!timer) {
      lastFrame = performance.now();
      timer = requestAnimationFrame(update);
    }
  }

  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-weather', 'data-weather-code', 'style'] });
  new ResizeObserver(sync).observe(scene);
  still.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  sync();
})();
