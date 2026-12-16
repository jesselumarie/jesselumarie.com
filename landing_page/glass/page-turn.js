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
    const bookmark = spread.querySelector('#book-close');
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
      const phase = (forward ? at : 1 - at) * (next.left ? 1 : .68);
      const curve = paperProfile(width, count, phase);
      const lift = Math.sin(Math.PI * phase);
      // The right edge pushes the ribbon up as it passes. The loose end
      // follows the sewn end a little later. Dragging back retraces the fold.
      const flap = t => t > 0 && t < 1 ? 1 - Math.cos(Math.PI * t) ** 4 : 0;
      const flutter = flap((phase - .54) / .14);
      bookmark.style.setProperty('--ribbon-lift', flap(phase / .47) + .05 * flutter);
      bookmark.style.setProperty('--ribbon-tail', flap((phase - .046) / .49) + .16 * flutter);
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
      bookmark.style.removeProperty('--ribbon-lift');
      bookmark.style.removeProperty('--ribbon-tail');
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
  window.GlassPaperTurn = {snapshot, mount};
})();
