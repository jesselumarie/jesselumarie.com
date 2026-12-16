(() => {
  'use strict';
  // Store normalized positions and pen pressure so the ink can resize with the signature.
  function sample(x, y, time, pressure, type, last, width, height) {
    const travel = last ? Math.hypot(x - last.x * width, y - last.y * height) : 0;
    if (last && travel < .7) return null;
    const speed = last ? travel / Math.max(1, time - last.time) : 0;
    const load = type === 'pen' && pressure > 0 ? pressure : .5;
    const weight = (.5 + Math.sqrt(.5 * load)) / (1 + .13 * Math.min(3, speed));
    return { x: x / width, y: y / height, time, load, distance: (last?.distance || 0) + travel,
      weight: last ? .6 * last.weight + .4 * weight : weight };
  }

  const angle = -22 * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const xy = (x, y) => x.toFixed(2) + ' ' + y.toFixed(2);
  function curve(points) {
    let d = '';
    for (let i = 1; i < points.length - 1; i++) {
      const p = points[i], next = points[i + 1];
      d += 'Q' + xy(p.x, p.y) + ' ' + xy((p.x + next.x) / 2, (p.y + next.y) / 2);
    }
    return d + 'L' + xy(points.at(-1).x, points.at(-1).y);
  }

  // Pigment gathers at the moving edges of the nib. Follow the stroke normal
  // around a bend so those edges never fold into a stripe down the middle.
  function ribbon(points, width, height, scale, offset, eraser, nibWidth) {
    const left = [], right = [];
    let firstCap, lastCap;
    for (let i = 0; i < points.length; i++) {
      const p = points[i], r = eraser ? 23 * (.93 + .14 * p.load) : nibWidth * p.weight / 2;
      const before = points[Math.max(0, i - 1)], after = points[Math.min(points.length - 1, i + 1)];
      const nx = (before.y - after.y) * height, ny = (after.x - before.x) * width;
      const length = Math.hypot(nx, ny);
      // Small skips along the fibers stay in place through redraws and undo.
      const flow = offset ? p.weight * (.87 + .28 * Math.sin(p.distance * .075 + 4 * offset)
        + .14 * Math.sin(p.distance * .31 - offset)) : 1;
      const a = r * scale * flow, b = eraser ? a * .55 : a;
      const shift = offset * (r - a);
      const x = p.x * width + shift * (length ? nx / length : cos);
      const y = p.y * height + shift * (length ? ny / length : sin);
      const arc = 'A' + xy(a, b) + ' -22 0 1 ';
      if (points.length === 1) {
        const start = xy(x - cos * a, y - sin * a);
        return 'M' + start + arc + xy(x + cos * a, y + sin * a) + arc + start + 'Z';
      }
      const major = a * (nx * cos + ny * sin), minor = b * (-nx * sin + ny * cos);
      const norm = Math.hypot(major, minor) || 1;
      const dx = (a * major * cos - b * minor * sin) / norm;
      const dy = (a * major * sin + b * minor * cos) / norm;
      left.push({ x: x - dx, y: y - dy }); right.push({ x: x + dx, y: y + dy });
      if (!i) firstCap = arc;
      lastCap = arc;
    }
    right.reverse();
    const start = xy(left[0].x, left[0].y);
    return 'M' + start + curve(left) + lastCap + xy(right[0].x, right[0].y) + curve(right) + firstCap + start + 'Z';
  }

  // Replay restores the site lettering. The visitor's ink still contains all
  // pen and felt passes since the last complete wipe, in their original order.
  function visibleInk(edits, count) {
    const guest = [], wipes = [];
    let cleared = false;
    for (let i = 0; i < count; i++) {
      const edit = edits[i];
      if (edit.type === 'clear' || edit.type === 'restore') {
        cleared = edit.type === 'clear';
        wipes.length = 0;
        if (cleared) guest.length = 0;
      } else {
        guest.push(edit);
        if (edit.type === 'eraser' && !cleared) wipes.push(edit);
      }
    }
    return { guest, wipes, cleared };
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { sample, ribbon, visibleInk }; return; }
  const pane = document.querySelector('.pane'), authored = pane.querySelector('.pane-ink');
  const signature = pane.querySelector('.signature-hand');
  const heading = signature.parentElement;
  const signatureWeight = parseFloat(getComputedStyle(signature.querySelector('.signature-ink use')).strokeWidth);
  const markerWidth = () => signatureWeight * heading.offsetWidth / signature.viewBox.baseVal.width;
  const pen = document.getElementById('glass-pen'), eraser = document.getElementById('glass-eraser');
  const menu = document.getElementById('sky-debug'), clear = document.getElementById('clear-glass');
  const undo = document.getElementById('undo-glass'), redo = document.getElementById('redo-glass');
  const svg = (tag, attrs, parent) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    parent.append(el);
    return el;
  };
  const surface = svg('svg', { class: 'drawing-glass', 'aria-hidden': 'true' }, pane);
  const defs = svg('defs', {}, surface);
  function mask(id) {
    return svg('mask', { id, x: 0, y: 0, width: '100%', height: '100%', maskUnits: 'userSpaceOnUse',
      'mask-type': 'luminance', 'color-interpolation': 'sRGB' }, defs);
  }
  const original = mask('original-ink-mask');
  const base = svg('rect', { width: '100%', height: '100%', fill: 'white' }, original);
  const wipes = svg('g', {}, original);
  const guest = mask('guest-ink-mask');
  const dye = svg('g', { class: 'guest-writing' }, surface);
  svg('rect', { width: '100%', height: '100%', mask: 'url(#guest-ink-mask)' }, dye);
  const edits = [], dirty = new Set();
  let width = pane.clientWidth, height = pane.clientHeight, tool, active, pointer, frame, serial = 0;
  let nibWidth = markerWidth();
  let nativeMask, beforeWipe, cursor = 0;

  // One self-contained vector exposure. The opening hand finishes on
  // camera pickup, leaving real text in the pane and only its ink in print.
  window.GlassPhotoInk = async ctx => {
    const state = visibleInk(edits, cursor);
    const box = pane.getBoundingClientRect();
    const density = Math.max(1, ctx.getTransform().a);
    const film = svg('svg', {width: width * density, height: height * density,
      viewBox: '0 0 ' + width + ' ' + height}, document.createDocumentFragment());
    const resources = document.querySelector('.ink-definitions defs').cloneNode(true);
    film.append(resources);
    if (!state.cleared) {
      const ink = svg('g', {fill: 'none', stroke: 'currentColor', 'stroke-linecap': 'round',
        'stroke-linejoin': 'round'}, film);
      // Rebuild the mask from the undo cursor. WebKit's live wipe mask is
      // a named canvas that cannot travel with a serialized image.
      if (state.wipes.length) {
        const cut = original.cloneNode(false);
        cut.append(base.cloneNode());
        for (const {group} of state.wipes) svg('use', {href: '#' + group.id}, cut);
        resources.append(cut);
        ink.setAttribute('mask', 'url(#original-ink-mask)');
      }
      for (const el of authored.querySelectorAll('svg')) {
        if (!el.getClientRects().length) continue;
        const style = getComputedStyle(el), m = el.getScreenCTM();
        if (!m || style.visibility === 'hidden') continue;
        const layer = svg('g', {transform: 'matrix(' + [m.a, m.b, m.c, m.d, m.e - box.left, m.f - box.top] + ')',
          color: style.color, 'stroke-width': style.strokeWidth}, ink);
        const copy = el.cloneNode(true);
        copy.setAttribute('width', el.viewBox.baseVal.width);
        copy.setAttribute('height', el.viewBox.baseVal.height);
        copy.setAttribute('overflow', 'visible');
        if (!el.closest('#signature')) {
          copy.setAttribute('filter', 'url(#fine-ink)');
          const originals = el.querySelectorAll('path');
          copy.querySelectorAll('path').forEach((path, i) => {
            const line = getComputedStyle(originals[i]);
            path.setAttribute('stroke-width', line.strokeWidth);
            path.setAttribute('vector-effect', line.vectorEffect);
          });
        }
        layer.append(copy);
      }

      // Use the same centerlines as the handwriting animation. Live glyph
      // positions account for line breaks, rotation and phone-specific insets.
      const range = document.createRange();
      ctx.save();
      for (const el of authored.querySelectorAll('.preface, .location, .clock, .weather-report, .peak-note > span')) {
        if (!el.getClientRects().length) continue;
        const text = el.firstChild, style = getComputedStyle(el);
        if (!text?.data || style.visibility === 'hidden') continue;
        const turn = el.closest('.intro, .conditions') || el;
        const matrix = new DOMMatrix(getComputedStyle(turn).transform);
        const angle = Math.atan2(matrix.b, matrix.a) * 180 / Math.PI;
        const scale = parseFloat(style.fontSize) / 1000;
        ctx.font = style.fontSize + ' ' + style.fontFamily;
        const metrics = ctx.measureText('M');
        const baseline = (metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2;
        const words = svg('g', {color: style.color, 'stroke-width': 78, filter: 'url(#fine-ink)'}, ink);
        for (let i = 0; i < text.length; i++) {
          const letter = window.GlassPenAlphabet[text.data[i]];
          if (!letter) continue;
          range.setStart(text, i);
          range.setEnd(text, i + 1);
          const rect = range.getBoundingClientRect();
          const x = rect.left + rect.width / 2 - box.left, y = rect.top + rect.height / 2 - box.top;
          const left = -letter[0] * scale / 2;
          const glyph = (ch, shift) => svg('path', {
            d: ch.slice(1).join(' '),
            transform: `translate(${x} ${y}) rotate(${angle}) translate(${shift} ${baseline}) scale(${scale})`,
          }, words);
          glyph(letter, left);
          if (!i && el.id === 'local-time') {
            const dot = window.GlassPenAlphabet['·'];
            glyph(dot, left - parseFloat(getComputedStyle(el, '::before').marginRight) - dot[0] * scale);
          }
        }
      }
      ctx.restore();
    }
    if (state.guest.length) {
      const mask = guest.cloneNode(true);
      const body = guest.querySelector('.guest-body');
      if (body) {
        const opacity = getComputedStyle(body).opacity;
        for (const el of mask.querySelectorAll('.guest-body')) el.setAttribute('opacity', opacity);
      }
      // The wet nib's animation does not survive serialization. Keep the dry rails.
      mask.querySelectorAll(':scope > g > path').forEach(path => path.remove());
      resources.append(mask);
      svg('rect', {width, height, fill: getComputedStyle(dye.firstChild).fill, mask: 'url(#guest-ink-mask)'}, film);
    }
    const image = new Image();
    image.src = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(film)], {type: 'image/svg+xml'}));
    try {
      await image.decode();
      ctx.drawImage(image, 0, 0, box.width, box.height);
    } finally { URL.revokeObjectURL(image.src); }
  };

  // WebKit paints the HTML lettering through an alpha image. Its named canvas
  // updates that image directly as the felt passes, including on Retina screens.
  function resetNativeMask() {
    if (!document.getCSSCanvasContext || !CSS.supports('mask-image', '-webkit-canvas(authored-wipes)')) return;
    const scale = Math.min(devicePixelRatio, 2, Math.sqrt(2400000 / (width * height)));
    const w = Math.max(1, Math.ceil(width * scale)), h = Math.max(1, Math.ceil(height * scale));
    nativeMask = document.getCSSCanvasContext('2d', 'authored-wipes', w, h);
    if (!nativeMask) return;
    nativeMask.setTransform(w / width, 0, 0, h / height, 0, 0);
    nativeMask.globalCompositeOperation = 'source-over';
    nativeMask.clearRect(0, 0, width, height);
    if (!authored.classList.contains('cleared')) nativeMask.fillRect(0, 0, width, height);
    authored.style.setProperty('--wipe-mask', '-webkit-canvas(authored-wipes)');
  }

  function paintNativeWipe(stroke) {
    nativeMask.globalCompositeOperation = 'destination-out';
    // Accumulate each felt band just once, even where the hand doubles back.
    stroke.layers.forEach(({ opacity }, i) => {
      nativeMask.globalAlpha = opacity;
      const band = new Path2D();
      for (const chunk of stroke.chunks) band.addPath(chunk.paths[i].outline);
      nativeMask.fill(band);
    });
    nativeMask.globalAlpha = 1;
  }

  function historyButtons() {
    undo.disabled = cursor === 0;
    redo.disabled = cursor === edits.length;
  }

  function record(edit) {
    edits.length = cursor;
    edits.push(edit);
    cursor++;
    historyButtons();
  }

  function renderHistory() {
    const state = visibleInk(edits, cursor);
    guest.replaceChildren();
    for (const stroke of state.guest) guest.append(stroke.group);
    wipes.replaceChildren();
    const masked = state.cleared || state.wipes.length > 0;
    authored.classList.toggle('cleared', state.cleared);
    authored.classList.toggle('has-wipes', masked);
    base.setAttribute('fill', state.cleared ? 'black' : 'white');
    if (masked) resetNativeMask();
    if (nativeMask) state.wipes.forEach(paintNativeWipe);
    else {
      for (const stroke of state.wipes) svg('use', { href: '#' + stroke.group.id }, wipes);
    }
  }

  function stepHistory(direction) {
    const next = cursor + direction;
    if (next < 0 || next > edits.length) return false;
    lift();
    document.dispatchEvent(new Event('glass-history-change'));
    cursor = next;
    renderHistory();
    historyButtons();
    return true;
  }

  function newStroke() {
    const wiping = tool === 'eraser';
    const group = svg('g', { fill: wiping ? 'black' : 'white' }, guest);
    if (wiping) {
      group.id = 'glass-wipe-' + ++serial;
      if (!authored.classList.contains('has-wipes')) resetNativeMask();
      if (nativeMask) {
        // Snapshot once at contact. Repainting over the last frame would
        // keep bleaching the feathered edge just from holding the felt still.
        beforeWipe = document.createElement('canvas');
        beforeWipe.width = nativeMask.canvas.width;
        beforeWipe.height = nativeMask.canvas.height;
        beforeWipe.getContext('2d').drawImage(nativeMask.canvas, 0, 0);
      } else svg('use', { href: '#' + group.id }, wipes);
      authored.classList.add('has-wipes');
    }
    // Paint each rail as one deposit, so adjacent chunks never double its opacity.
    // The nap brushes away a little dye before the full pad makes contact.
    const rails = wiping
      ? [[1.06, 0, .18], [.99, 0, .39], [.92, 0, .63], [.84, 0, 1]]
      : [[1, 0, 1], [.24, -.98, .46], [.16, .95, .33], [.12, -.34, .18], [.055, .46, .16]];
    const layers = rails.map(([scale, offset, opacity], i) => ({
      scale, offset, opacity, el: svg('g', i === 0 && !wiping ? { class: 'guest-body' } : { opacity }, group),
    }));
    const stroke = { type: tool, group, layers, wiping, chunks: [], last: null };
    if (!wiping && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      stroke.wet = { path: svg('path', {}, group), points: [] };
    }
    record(stroke);
    return stroke;
  }

  // A short, denser wake follows the nib and evaporates even during a pause.
  // It never becomes part of a saved stroke.
  function wetTip(wet) {
    const end = wet.points.at(-1).time;
    wet.points = wet.points.filter(p => p.time > end - 320);
    const tail = wet.points.map(p => ({ ...p, weight: p.weight * (1 - (end - p.time) / 350) }));
    wet.path.setAttribute('d', ribbon(tail, width, height, .84, 0, false, nibWidth));
    wet.fade ??= wet.path.animate([{ opacity: .29 }, { opacity: 0 }], { duration: 440, fill: 'forwards' });
    wet.fade.currentTime = 0;
  }

  function flush() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    for (const chunk of dirty) {
      for (const layer of chunk.paths) {
        const d = ribbon(chunk.points, width, height, layer.scale, layer.offset, chunk.wiping, nibWidth);
        layer.path.setAttribute('d', d);
        if (nativeMask && chunk.wiping) layer.outline = new Path2D(d);
      }
    }
    if (dirty.size && active?.wet) wetTip(active.wet);
    if (dirty.size && beforeWipe) {
      nativeMask.globalCompositeOperation = 'copy';
      nativeMask.drawImage(beforeWipe, 0, 0, width, height);
      paintNativeWipe(active);
    }
    dirty.clear();
  }
  function add(event, rect) {
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    const p = sample(x, y, event.timeStamp, event.pressure, event.pointerType, active.last, width, height);
    if (!p) return;
    let chunk = active.chunks.at(-1);
    // End the ribbon with a round cap when a scrub doubles back. Otherwise
    // the outgoing and returning outlines cross and pinch off the turn.
    const previous = chunk?.points.at(-2);
    const turn = previous && (p.x - active.last.x) * (active.last.x - previous.x) * width ** 2
      + (p.y - active.last.y) * (active.last.y - previous.y) * height ** 2 < 0;
    if (!chunk || turn || chunk.points.length >= 72) {
      chunk = { points: active.last ? [active.last] : [], wiping: active.wiping,
        paths: active.layers.map(layer => ({ ...layer, path: svg('path', {}, layer.el) })) };
      active.chunks.push(chunk);
    }
    chunk.points.push(p);
    active.wet?.points.push(p);
    dirty.add(chunk);
    if (active.wiping) window.GlassSound?.wipe(x, y, p.load, p.time, width);
    else window.GlassSound?.stroke(x, y, p.load, p.time, width);
    active.last = p;
  }
  function move(event) {
    if (event.pointerId !== pointer) return;
    const rect = surface.getBoundingClientRect();
    for (const point of event.getCoalescedEvents?.() || []) add(point, rect);
    add(event, rect);
    if (!frame && dirty.size) frame = requestAnimationFrame(flush);
  }
  function lift() {
    if (!active) return;
    flush();
    window.GlassSound?.lift();
    const id = pointer;
    beforeWipe = null;
    if (active.wet) {
      const { wet } = active;
      wet.fade.finished.then(() => wet.path.remove());
      active.wet = null;
    }
    active = null; pointer = null;
    if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
  }
  function choose(next) {
    lift();
    tool = next;
    if (next) {
      pane.dataset.tool = next;
      menu.open = false;
    } else delete pane.dataset.tool;
    pen.setAttribute('aria-pressed', String(next === 'pen'));
    eraser.setAttribute('aria-pressed', String(next === 'eraser'));
    pen.title = next === 'pen' ? 'Put down the marker (Esc)' : 'Pick up the marker';
    eraser.title = next === 'eraser' ? 'Put down the eraser (Esc)' : 'Pick up the eraser';
  }
  surface.addEventListener('pointerdown', event => {
    if (!tool || active || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    pointer = event.pointerId;
    active = newStroke();
    surface.setPointerCapture(pointer);
    move(event);
  });
  surface.addEventListener('pointermove', move);
  surface.addEventListener('pointerup', event => {
    if (event.pointerId === pointer) { move(event); lift(); }
  });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    surface.addEventListener(name, event => { if (event.pointerId === pointer) lift(); });
  }
  window.addEventListener('blur', lift);
  pen.addEventListener('click', () => choose(tool === 'pen' ? null : 'pen'));
  eraser.addEventListener('click', () => choose(tool === 'eraser' ? null : 'eraser'));
  // A stroke that ends over the sill is still captured by the pane.
  // Only a fresh click on the frame or another object puts the tool back.
  pane.closest('.window').addEventListener('click', event => {
    if (tool && !event.target.closest('.pane, #glass-pen, #glass-eraser')) choose(null);
  }, true);
  undo.addEventListener('click', () => stepHistory(-1));
  redo.addEventListener('click', () => stepHistory(1));
  document.addEventListener('keydown', event => {
    if (event.target.closest?.('dialog[open]')) return;
    if (tool && event.key === 'Escape') choose(null);
    if (event.defaultPrevented || event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey)) return;
    if (event.target.isContentEditable || event.target.closest?.('input, textarea, select')) return;
    const key = event.key.toLowerCase();
    if (key === 'z') {
      if (stepHistory(event.shiftKey ? 1 : -1)) event.preventDefault();
    } else if (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey) {
      if (stepHistory(1)) event.preventDefault();
    }
  });
  menu.addEventListener('toggle', () => { if (menu.open) choose(null); });
  document.getElementById('replay-writing').addEventListener('click', () => {
    choose(null);
    if (!authored.classList.contains('has-wipes')) return;
    record({ type: 'restore' });
    renderHistory();
  });
  clear.addEventListener('click', () => {
    choose(null);
    if (authored.classList.contains('cleared') && !guest.querySelector('.guest-body')) return;
    record({ type: 'clear' });
    renderHistory();
  });
  const resize = new ResizeObserver(() => {
    const nextNibWidth = markerWidth();
    if (width === pane.clientWidth && height === pane.clientHeight && nibWidth === nextNibWidth) return;
    lift();
    width = pane.clientWidth; height = pane.clientHeight;
    nibWidth = nextNibWidth;
    // Redo can bring detached strokes back after a phone has rotated.
    for (const edit of edits) for (const chunk of edit.chunks || []) dirty.add(chunk);
    flush();
    renderHistory();
  });
  resize.observe(pane);
  resize.observe(heading);
  pen.disabled = eraser.disabled = false;
  clear.hidden = undo.hidden = redo.hidden = false;
  menu.inert = false;
})();
