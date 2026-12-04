// Bend the original exposure in the toy's local coordinates. The heavy stuffing,
// loose wings and wired pom each respond to impulses from the body independently.
(() => {
  const toy = document.getElementById('sill-moogle');
  if (!toy) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  function smooth(a, b, x) {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }

  const padding = .20, image = new Image();
  let texture, layer, canvas, ctx, pixels, lastDraw, rasterWidth = 0, rasterHeight = 0;
  let last, tail = 0, pin = 0, pinU = 0, pinV = 0;
  const spring = () => ({amount: 0, speed: 0});
  const neck = spring(), pom = spring(), wing = spring(), stuffing = spring();
  function warm() {
    if (reduced.matches || image.src) return;
    const url = getComputedStyle(toy, '::before').backgroundImage.match(/^url\(["']?(.*?)["']?\)$/)?.[1];
    if (!url) return;
    image.onload = () => {
      const src = document.createElement('canvas');
      src.width = image.naturalWidth; src.height = image.naturalHeight;
      const brush = src.getContext('2d', {willReadFrequently: true});
      if (!brush) return;
      brush.drawImage(image, 0, 0);
      texture = brush.getImageData(0, 0, src.width, src.height);
    };
    image.src = url;
  }
  toy.addEventListener('pointerenter', warm, {passive: true});
  toy.addEventListener('pointerdown', warm, {passive: true});

  function reset() {
    cancelAnimationFrame(tail); tail = 0;
    last = lastDraw = null; pin = 0;
    for (const s of [neck, pom, wing, stuffing]) s.amount = s.speed = 0;
    toy.removeAttribute('data-fabric');
  }

  function integrate(s, impulse, target, stiffness, damping, limit, dt) {
    s.speed = clamp(s.speed + impulse, -limit * 24, limit * 24);
    // A short internal step keeps the cloth response consistent at 30 or 120 Hz.
    const count = Math.max(1, Math.ceil(dt * 120)), h = dt / count;
    for (let i = 0; i < count; i++) {
      s.speed += ((target - s.amount) * stiffness - damping * s.speed) * h;
      s.amount = clamp(s.amount + h * s.speed, -limit, limit);
    }
  }

  // An inverse texture mesh makes a continuous, transparent silhouette:
  // there are no separately cut sprites or seams between the fabric panels.
  const cols = 23, rows = 29, stride = cols * 2, uv = new Float32Array(rows * stride);
  function deform() {
    const {width: iw, height: ih} = texture, aspect = iw / ih;
    for (let iy = 0, i = 0; iy < rows; iy++) {
      const y = iy / (rows - 1) * (1 + padding * 2) - padding;
      for (let ix = 0; ix < cols; ix++) {
        const x = ix / (cols - 1) * (1 + padding * 2) - padding;
        const head = 1 - smooth(.44, .66, y);
        const ball = smooth(.50, .69, x) * (1 - smooth(.20, .29, y));
        const flap = smooth(.24, .47, Math.abs(x - .5)) * smooth(.39, .48, y) * (1 - smooth(.64, .75, y));
        const grip = 1 - pin * (1 - smooth(.03, .29, Math.hypot((x - pinU) * aspect, y - pinV)));
        // The head pivots at its chin, the antenna at its seam, wings at the back.
        const dx = head * (.57 - y) * neck.amount + ball * (.17 - y) * pom.amount;
        const dy = head * ((x - .50) * aspect * neck.amount + stuffing.amount)
          + ball * (x - .54) * aspect * pom.amount + flap * wing.amount;
        uv[i++] = (x - grip * dx / aspect) * iw - .5;
        uv[i++] = (y - grip * dy) * ih - .5;
      }
    }
  }

  function draw(width, height) {
    if (!texture) return;
    // A held toy can finish settling while the hand joint is still active.
    // Reuse its texture until the fabric moves a fraction of a screen pixel.
    const shape = [width, height, neck.amount, pom.amount, wing.amount, stuffing.amount, pin, pinU, pinV];
    if (lastDraw && shape.every((value, i) => Math.abs(value - lastDraw[i]) < .00025)) return;
    if (!layer) {
      layer = document.createElement('span'); layer.className = 'plush-fabric';
      layer.style.setProperty('--fabric-bleed', padding * 100 + '%');
      layer.setAttribute('aria-hidden', 'true');
      canvas = document.createElement('canvas');
      layer.append(canvas); toy.append(layer);
      ctx = canvas.getContext('2d');
    }
    if (!ctx) return;
    if (rasterWidth !== width || rasterHeight !== height) {
      rasterWidth = width; rasterHeight = height;
      layer.style.width = width + 'px'; layer.style.height = height + 'px';
      const density = clamp(window.devicePixelRatio || 1, 1.5, 2);
      canvas.width = Math.ceil(width * (1 + padding * 2) * density);
      canvas.height = Math.ceil(height * (1 + padding * 2) * density);
      pixels = ctx.createImageData(canvas.width, canvas.height);
    }
    deform();
    const {width: w, height: h, data: dst} = pixels;
    const {width: iw, height: ih, data: src} = texture;
    const rowStep = (rows - 1) / h, colStep = (cols - 1) / w;
    for (let y = 0; y < h; y++) {
      const row = (y + .5) * rowStep, base = Math.floor(row) * stride, fy = row % 1;
      for (let cell = 0, x = 0; cell < cols - 1; cell++) {
        const i = base + cell * 2;
        const u0 = uv[i] + fy * (uv[i + stride] - uv[i]);
        const v0 = uv[i+1] + fy * (uv[i+1+stride] - uv[i+1]);
        const du = (uv[i+2] + fy * (uv[i+2+stride] - uv[i+2]) - u0) * colStep;
        const dv = (uv[i+3] + fy * (uv[i+3+stride] - uv[i+3]) - v0) * colStep;
        const offset = x + .5 - cell / colStep;
        let u = u0 + offset * du, v = v0 + offset * dv;
        const end = Math.min(w, Math.ceil((cell + 1) / colStep - .5));
        for (; x < end; x++, u += du, v += dv) {
          const out = (y * w + x) * 4;
          if (u < 0 || v < 0 || u >= iw - 1 || v >= ih - 1) { dst[out+3] = 0; continue; }
          const left = Math.floor(u), top = Math.floor(v), tx = u - left, ty = v - top;
          const a = (top * iw + left) * 4, b = a + iw * 4;
          // Interpolate coverage first so the translucent fur keeps its color
          // against both the bright window and the dark mountains.
          const tl = (1 - tx) * (1 - ty) * src[a+3], tr = tx * (1 - ty) * src[a+7];
          const bl = (1 - tx) * ty * src[b+3], br = tx * ty * src[b+7];
          const coverage = tl + tr + bl + br;
          dst[out+3] = coverage;
          if (coverage > 0) for (let k = 0; k < 3; k++) {
            dst[out+k] = (tl * src[a+k] + tr * src[a+k+4] + bl * src[b+k] + br * src[b+k+4]) / coverage;
          }
        }
      }
    }
    ctx.putImageData(pixels, 0, 0);
    lastDraw = shape;
    toy.dataset.fabric = '';
  }

  function paint(el, pose) {
    if (!pose || reduced.matches) { reset(); return; }
    cancelAnimationFrame(tail); tail = 0;
    if (!last && pose.asleep) return;
    warm();
    const dt = clamp((pose.now - (last?.now ?? pose.now)) / 1000, 0, .05);
    const c = Math.cos(pose.angle), s = Math.sin(pose.angle);
    const dx = pose.vx - (last?.vx || 0), dy = pose.vy - (last?.vy || 0);
    const kickX = clamp((c * dx + s * dy) / pose.height, -12, 12);
    const kickY = clamp((-s * dx + c * dy) / pose.height, -12, 12);
    const twist = pose.spin - (last?.spin || 0);
    const hanging = pose.hand ? 1 : 0;
    if (pose.hand) {
      pin = 1;
      pinU = .50 + pose.gripX / pose.width;
      pinV = .64 + pose.gripY / pose.height;
    } else pin *= Math.exp(-16 * dt);
    integrate(neck, -.30 * kickX - .12 * twist, .041 * s * hanging, 210, 18, .13, dt);
    integrate(pom, -.46 * kickY - .29 * kickX - .50 * twist,
      (.22 * (c - 1) + .10 * s) * hanging, 115, 10, .55, dt);
    integrate(wing, -.33 * kickY, .038 * (c - 1) * hanging, 170, 13, .063, dt);
    integrate(stuffing, -.16 * kickY, 0, 245, 21, .036, dt);
    draw(pose.width, pose.height);
    last = pose;
    if (pose.asleep) {
      if ([pom, neck, wing, stuffing].some(s => Math.abs(s.amount) + Math.abs(s.speed) * .05 > .001)) {
        tail = requestAnimationFrame(now => paint(el, {...pose, now}));
      } else reset();
    }
  }
  window.GlassPlushArt = paint;
  reduced.addEventListener('change', reset);
  window.addEventListener('pagehide', reset);
})();
