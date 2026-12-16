// Arc-length integration keeps the printed paper inextensible as the free edge
// leads the turn and the bound edge gradually follows it over the sewing.
(() => {
  function paperProfile(width, count, progress) {
    const points = [];
    const bow = Math.sin(Math.PI * progress);
    let x = 0, z = 0;
    for (let i = 0; i <= count; i++) {
      const angle = -Math.PI * progress - bow * (i / count - .5) * 1.58;
      if (i) {
        const tangent = (points[i - 1].angle + angle) / 2;
        x += width / count * Math.cos(tangent);
        z -= width / count * Math.sin(tangent);
      }
      points.push({x, z, angle});
    }
    return points;
  }
  function projectStrip(a, b, step, distance, eyeY) {
    const frontFacing = a.x / (distance - a.z) <= b.x / (distance - b.z);
    const from = frontFacing ? a : b, to = frontFacing ? b : a;
    // Project both endpoints of each strip from the same eye. This keeps the
    // upper and lower edges sewn together, including through an edge-on turn.
    const depth = (from.z - to.z) / (step * distance);
    const scale = (to.x - from.x) / step;
    const shear = (to.y - from.y) / step + eyeY * depth;
    const matrix = [scale, shear, 0, depth, 0, 1, 0, 0, 0, 0, 1, 0,
      from.x, from.y - eyeY * from.z / distance, 0, 1 - from.z / distance];
    return {frontFacing, matrix};
  }
  if (typeof module !== 'undefined') module.exports = {paperProfile, projectStrip};
  if (typeof document === 'undefined') return;

  // A single length of grosgrain. Integrate from the sewing at the head
  // of the spine. Bending the free end toward the reader shortens only its
  // projection. The first stitches never move.
  function drawRibbon(canvas, fold = 0, sweep = 0) {
    if (fold === 1 && canvas.hasAttribute('data-tucked')) return;
    const ctx = canvas.getContext('2d');
    const scale = Math.min(devicePixelRatio, 2);
    const overhang = parseFloat(getComputedStyle(canvas).getPropertyValue('--overhang'));
    const h = canvas.height / scale - overhang, w = canvas.width / scale;
    const tape = Math.min(14, Math.max(7, h * .016));
    const lift = Math.sin(Math.PI * fold);
    canvas.toggleAttribute('data-tucked', fold === 1);
    const count = 88, step = h / count;
    ctx.setTransform(scale, 0, 0, scale, 0, overhang * scale);
    ctx.clearRect(0, -overhang, w, h + overhang);
    const points = [];
    let y = 0, z = 0, x = w / 2;
    for (let i = 0; i <= count; i++) {
      const s = i / count;
      // Start with the free end. The last bend carries the tab up over the
      // headband, where the rest of the tape drops behind the boards.
      const loose = Math.max(0, s - .032);
      const drape = tape * (1 - Math.exp(-9 * s)) * (.79 + .32 * s + .24 * Math.sin(7 * s) + .15 * s ** 16);
      const next = w / 2 + drape + lift * sweep * loose * Math.sin(3 * s + fold);
      const angle = 2.18 * fold + lift * (.92 * s - .36);
      if (i) {
        const length = Math.sqrt(Math.max(0, step * step - (next - x) ** 2));
        y += length * Math.cos(angle);
        z += length * Math.sin(angle);
      }
      x = next;
      const twist = .42 * Math.exp(-16 * s) + .23 * Math.sin(8 * s) + lift * Math.sin(s * 5 - fold * 8);
      const radius = tape * .5 * Math.cos(twist) * (1 + z / (h * 4));
      points.push({x, y, z, radius, twist, angle});
      if (y < -overhang) break;
    }

    // Contact shadow fades as the cloth peels off the paper.
    ctx.save();
    ctx.globalAlpha = 1 - fold;
    ctx.lineWidth = tape * .98;
    ctx.filter = 'blur(' + scale * (1 + 6 * fold) + 'px)';
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x + 1.5 + .05 * p.z, p.y + 1.5);
    const shadow = ctx.createLinearGradient(0, 0, 0, h);
    shadow.addColorStop(0, '#3515083d');
    shadow.addColorStop(.58, 'rgba(49, 23, 10,' + (.36 - .24 * fold) + ')');
    shadow.addColorStop(.96, 'rgba(49, 23, 10,' + (.31 - .24 * fold) + ')');
    shadow.addColorStop(1, '#35150800');
    ctx.strokeStyle = shadow;
    ctx.stroke();
    ctx.restore();
    // A fixed seam joins the moving strip to the headband, even edge on.
    ctx.fillStyle = '#58201a';
    ctx.fillRect(w / 2 - tape * .46, -1, tape * .92, 2);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const light = .16 * Math.sin(b.twist * 2) - .24 * Math.sin(b.angle * 2) + .055 * Math.cos(i * .31);
      const satin = ctx.createLinearGradient(b.x - b.radius, 0, b.x + b.radius, 0);
      for (const [at, luminosity] of [[0,22],[.09,50],[.16,31],[.45,39],[.8,30],[.93,44],[1,22]]) {
        satin.addColorStop(at, 'hsl(7 59% ' + (luminosity * (1 + light)) + '%)');
      }
      ctx.fillStyle = satin;
      ctx.beginPath();
      ctx.moveTo(a.x - a.radius, a.y);
      ctx.lineTo(a.x + a.radius, a.y);
      const edge = b.y + (b.y < a.y ? -.6 : .6);
      ctx.lineTo(b.x + b.radius, edge);
      if (i === count) ctx.lineTo(b.x, b.y - tape * .36);
      ctx.lineTo(b.x - b.radius, edge);
      ctx.fill();
    }
    // Crosswise ribs catch the light. The first threads disappear into the crease.
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = '#ffe4b912';
    for (let row = 1 - overhang; row < h; row += 1.6) ctx.fillRect(0, row, w, .55);
    const seam = ctx.createLinearGradient(0, 0, 0, tape * 1.8);
    seam.addColorStop(0, '#210e09e0');
    seam.addColorStop(1, '#38191400');
    ctx.fillStyle = seam;
    ctx.fillRect(0, 0, w, tape * 2);
    const loop = ctx.createLinearGradient(0, -overhang, 0, 0);
    loop.addColorStop(0, '#200b08cc');
    loop.addColorStop(.25, '#ffe3b661');
    loop.addColorStop(1, '#200b08ca');
    ctx.fillStyle = loop;
    ctx.fillRect(0, -overhang, w, overhang);
    ctx.globalCompositeOperation = 'source-over';
  }

  function bindRibbon(spread) {
    const canvas = spread.closest('dialog').querySelector('.book-ribbon');
    const scale = Math.min(devicePixelRatio, 2);
    canvas.width = canvas.offsetWidth * scale;
    canvas.height = canvas.offsetHeight * scale;
    drawRibbon(canvas);
  }

  function printed(source) {
    const copy = source.cloneNode(true);
    const liveScroll = source.querySelectorAll('.book-leaf, .book-index-scroll');
    copy.querySelectorAll('.book-leaf, .book-index-scroll').forEach((el, i) => {
      el.dataset.paperScroll = liveScroll[i].scrollTop;
    });
    for (const el of [copy, ...copy.querySelectorAll('[id]')]) {
      if (el.id.startsWith('book-')) el.classList.add(el.id);
      el.removeAttribute('id');
    }
    copy.querySelectorAll('[hidden]').forEach(el => el.remove());
    copy.classList.add('book-print');
    copy.inert = true;
    return copy;
  }

  function snapshot(spread) {
    const left = spread.querySelector('.book-index');
    const right = spread.querySelector('.book-paper');
    const two = !!(left.offsetWidth && right.offsetWidth);
    const visible = right.offsetWidth ? right : left;
    return {left: two ? printed(left) : null, right: printed(visible), width: visible.offsetWidth,
      spine: two ? right.offsetLeft : visible.offsetLeft, height: visible.offsetHeight};
  }

  function element(className, parent) {
    const el = document.createElement('div');
    el.className = className;
    parent.append(el);
    return el;
  }

  function mount(spread, old, next, forward, grip = .58) {
    const stage = element('book-turn-stage', spread);
    stage.inert = true;
    stage.setAttribute('aria-hidden', 'true');
    const {width, height, spine} = next;
    stage.style.setProperty('--paper-width', width + 'px');
    stage.style.setProperty('--paper-height', height + 'px');
    stage.style.setProperty('--paper-spine', spine + 'px');
    const distance = width * 8, eyeY = height * (.5 + .08 * grip);
    if (!next.left) stage.classList.add('book-turn-single');
    const front = forward ? old.right : next.right;
    const back = forward ? next.left : old.left;
    const stationary = forward ? old.left : old.right;
    if (stationary) {
      const fixed = element('book-stationary', stage);
      fixed.style.left = (forward ? 0 : spine) + 'px';
      fixed.append(stationary);
    }
    const shadow = element('book-fold-shadow', stage);
    const ribbon = spread.closest('dialog').querySelector('.book-ribbon');
    const count = 8, step = width / count, strips = [];
    for (let i = 0; i < count; i++) {
      const strip = element('book-strip', stage);
      strip.style.width = (step + 1) + 'px';
      for (const [page, verso] of [[front, false], [back, true]]) {
        const face = element('book-strip-face' + (verso ? ' book-strip-back' : ''), strip);
        if (page) {
          const print = page.cloneNode(true);
          print.style.left = (-step * (verso ? count - 1 - i : i)) + 'px';
          face.append(print);
        }
      }
      strips.push({strip, faces: strip.children});
    }
    stage.querySelectorAll('[data-paper-scroll]').forEach(el => { el.scrollTop = Number(el.dataset.paperScroll); });
    let at = 0, frame = 0;
    function draw(progress) {
      at = Math.min(1, Math.max(0, progress));
      const phase = forward ? at : 1 - at;
      const curve = paperProfile(width, count, phase);
      const lift = Math.sin(Math.PI * phase);
      // Park the ribbon behind the headband before the paper sweeps through
      // the gutter. Reversing a drag unwinds the same path.
      const travel = Math.min(1, Math.min(at, 1 - at) / .25);
      drawRibbon(ribbon, travel * travel * (3 - 2 * travel), (next.left ? -1 : 1) * (38 + grip * 8));
      // A low grip lifts the free corner; a high grip pulls it down.
      curve.forEach((point, i) => { point.y = -grip * width * .062 * lift * (i / count) ** 1.6; });
      // Shade the shared edges, so the light runs through each join.
      const shade = point => .20 * lift * Math.abs(Math.sin(point.angle));
      strips.forEach(({strip, faces}, i) => {
        const a = curve[i], b = curve[i+1];
        const {frontFacing, matrix} = projectStrip(a, b, step, distance, eyeY);
        strip.style.transform = 'matrix3d(' + matrix.join(',') + ')';
        strip.style.zIndex = 2 + Math.round((a.z + b.z) / 2);
        faces[0].hidden = !frontFacing;
        faces[1].hidden = frontFacing;
        strip.style.setProperty('--shade-left', shade(frontFacing ? a : b));
        strip.style.setProperty('--shade-right', shade(frontFacing ? b : a));
      });
      const tip = curve[count];
      const shadowWidth = Math.max(3, tip.z * .72);
      const left = spine + tip.x - shadowWidth * .38;
      shadow.style.width = shadowWidth + 'px';
      shadow.style.left = left + 'px';
      shadow.style.clipPath = `inset(0 ${Math.max(0, left + shadowWidth - spine - width)}px 0 ${Math.max(0, -left)}px)`;
      shadow.style.opacity = (.30 * lift).toFixed(3);
    }
    function remove() {
      cancelAnimationFrame(frame);
      drawRibbon(ribbon);
      stage.remove();
    }
    function settle(target, done) {
      cancelAnimationFrame(frame);
      const from = at, began = performance.now();
      const duration = 160 + 530 * Math.abs(target - from);
      const released = from > 0 && from < 1;
      function tick(now) {
        const t = Math.min(1, (now - began) / duration);
        const ease = released ? 1 - (1 - t) ** 3 : t * t * (3 - 2 * t);
        draw(from + ease * (target - from));
        if (t < 1) frame = requestAnimationFrame(tick);
        else { remove(); done?.(); }
      }
      frame = requestAnimationFrame(tick);
    }
    draw(0);
    return {draw, settle, remove};
  }
  window.GlassPaperTurn = {snapshot, mount, bindRibbon};
})();
