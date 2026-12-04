(() => {
  'use strict';
  if (!document.fonts || !window.SVGGeometryElement) return;
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  const sequence = [
    ['.preface', 2200], ['.signature-hand', 4500], ['.signature-line', 510],
    ['.main-links', 1550], ['.monogram', 730], ['.conditions', 2300],
    ['.mountain-notes', 2950], ['.elsewhere', 2380],
  ];
  const lift = 180;
  let frame, fallback, stage, started, active;

  function signature(svg) {
    const isName = svg.classList.contains('signature-hand');
    const artwork = svg.querySelector('.signature-ink');
    const sources = isName ? svg.querySelectorAll('#signature-strokes path') :
      [artwork.firstElementChild, artwork.lastElementChild];
    const make = tag => document.createElementNS(svg.namespaceURI, tag);
    const mask = make('mask'), fresh = make('g');
    const box = svg.viewBox.baseVal;
    mask.id = isName ? 'writing-name' : 'writing-rule';
    mask.setAttribute('maskUnits', 'userSpaceOnUse');
    mask.setAttribute('x', -12);
    mask.setAttribute('y', -12);
    mask.setAttribute('width', box.width + 24);
    mask.setAttribute('height', box.height + 24);
    mask.setAttribute('stroke', 'white');
    mask.setAttribute('stroke-width', isName ? 12 : 8);
    fresh.setAttribute('stroke-width', isName ? 5.1 : 2.3);
    fresh.setAttribute('stroke-opacity', '.21');
    svg.append(mask, fresh);

    let distance = 0, lastPoint;
    const strokes = Array.from(sources, source => {
      const length = source.getTotalLength(), point = source.getPointAtLength(0);
      if (lastPoint) distance += 12 + Math.min(42, Math.hypot(point.x - lastPoint.x, point.y - lastPoint.y) * .26);
      const start = distance;
      distance += Math.max(9, length);
      lastPoint = source.getPointAtLength(length);
      const cut = make('path');
      cut.setAttribute('d', source.getAttribute('d'));
      cut.setAttribute('visibility', 'hidden');
      const wet = cut.cloneNode();
      mask.append(cut);
      fresh.append(wet);
      return { cut, wet, start, end: distance, length, progress: -1, tail: -1 };
    });
    artwork.setAttribute('mask', 'url(#' + mask.id + ')');

    function position(t, stroke) {
      const p = Math.max(0, Math.min(1, (t - stroke.start) / (stroke.end - stroke.start)));
      return p * (.68 + .32 * p * (3 - 2 * p));
    }
    return {
      draw(fraction) {
        // The latest few millimetres briefly hold more dye before the solvent flashes off.
        const wake = isName ? 47 : 34;
        const t = fraction * (distance + wake);
        for (const s of strokes) {
          const tip = position(t, s), tail = position(t - wake, s);
          if (tip !== s.progress) {
            s.cut.setAttribute('visibility', tip ? 'visible' : 'hidden');
            s.cut.setAttribute('stroke-dasharray', (tip * s.length) + ' ' + (s.length + 1));
            if (tip > 0 && tip < 1) window.GlassSound?.trace(s.cut, tip * s.length);
            else if (s.progress > 0 && s.progress < 1) window.GlassSound?.lift();
          }
          if (tip !== s.progress || tail !== s.tail) {
            s.wet.setAttribute('visibility', tip > tail ? 'visible' : 'hidden');
            s.wet.setAttribute('stroke-dasharray', ((tip - tail) * s.length) + ' ' + (s.length + 1));
            s.wet.setAttribute('stroke-dashoffset', -tail * s.length);
            s.progress = tip; s.tail = tail;
          }
        }
      },
      finish() {
        artwork.removeAttribute('mask');
        mask.remove();
        fresh.remove();
      },
    };
  }

  function finish() {
    clearTimeout(fallback);
    fallback = undefined;
    cancelAnimationFrame(frame);
    active?.finish();
    window.GlassSound?.lift();
    active = null;
    root.classList.remove('writing');
    for (const el of document.querySelectorAll('[data-pen-started]')) el.removeAttribute('data-pen-started');
  }

  function draw(now) {
    try {
      while (stage < sequence.length) {
        const [selector, duration] = sequence[stage];
        const elapsed = now - started;
        if (elapsed < 0) break; // Travel to the next part of the pane with the tip lifted.
        const el = document.querySelector(selector);
        if (elapsed >= duration) {
          active?.finish();
          window.GlassSound?.lift();
          active = null;
          el.dataset.penStarted = '';
          started += duration + lift;
          stage++;
          continue;
        }
        if (!el.hasAttribute('data-pen-started')) {
          active = el.matches('.signature-hand, .signature-line')
            ? signature(el) : window.GlassPenMarks.prepare(el);
          el.dataset.penStarted = '';
        }
        active?.draw(elapsed / duration);
        break;
      }
      if (stage < sequence.length) frame = requestAnimationFrame(draw);
      else finish();
    } catch (error) {
      finish();
      console.error('Glass handwriting:', error);
    }
  }

  function start() {
    finish();
    if (still.matches || document.hidden || !window.GlassPenMarks) return;
    stage = 0;
    root.classList.add('writing');
    const loading = fallback = setTimeout(finish, 1000);
    document.fonts.load('24px "Window Hand"').then(faces => {
      if (fallback !== loading || !root.classList.contains('writing')) return;
      if (!faces.length) { finish(); return; }
      clearTimeout(fallback);
      frame = requestAnimationFrame(now => { started = now; draw(now); });
    }).catch(finish);
  }

  // Stage the first paint only when we can complete the effect. An interrupted page
  // load, back navigation or a reader moving directly to a link gets the native ink.
  const navigation = performance.getEntriesByType('navigation')[0];
  if (!still.matches && !document.hidden && navigation?.type !== 'back_forward') {
    root.classList.add('writing');
    fallback = setTimeout(finish, 1000);
  }
  function skip() { if (root.classList.contains('writing')) finish(); }
  document.addEventListener('glass-history-change', skip);
  document.addEventListener('focusin', skip);
  // A tap on bare glass can unlock the nib sound during the opening handwriting.
  document.addEventListener('pointerdown', event => {
    if (event.target.closest('a, button, input, summary, select')) skip();
  }, { capture: true });
  document.addEventListener('pointerover', event => { if (event.target.closest('.pane a')) skip(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) skip(); });
  window.addEventListener('pagehide', skip);
  window.addEventListener('resize', skip);
  still.addEventListener('change', skip);
  document.addEventListener('readystatechange', () => {
    if (root.classList.contains('writing')) start();
    if (!window.GlassPenMarks) return;
    const replay = document.getElementById('replay-writing');
    replay.hidden = false;
    const replayLabel = () => { replay.textContent = still.matches ? 'Restore writing' : 'Replay handwriting'; };
    replayLabel();
    still.addEventListener('change', replayLabel);
    replay.addEventListener('click', () => {
      const controls = replay.closest('details');
      controls.open = false;
      controls.querySelector('summary').focus({ preventScroll: true });
      start();
    });
  }, { once: true });
})();
