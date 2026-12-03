// Trace the same open contours that produced Window Hand's filled glyphs.
(() => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = tag => document.createElementNS(ns, tag);
  const span = className => {
    const node = document.createElement('span');
    node.className = className;
    return node;
  };

  function prepare(element) {
    if (!window.GlassPenAlphabet) return null;
    const strokes = [], cleanup = [];
    let total = 0, finished = false;

    function finish() {
      if (finished) return;
      finished = true;
      for (const restore of cleanup.reverse()) restore();
    }

    function record(length, paint) {
      strokes.push({ start: total, length, paint, previous: 0 });
      total += length;
    }

    function trace(path, scale) {
      const length = path.getTotalLength();
      if (!length) return;
      path.setAttribute('pathLength', '1');
      path.style.strokeDasharray = '1';
      path.style.visibility = 'hidden';
      const filled = path.getAttribute('fill') === 'currentColor';
      record(Math.max(1, length * scale), fraction => {
        path.style.visibility = fraction ? 'visible' : 'hidden';
        path.style.strokeDashoffset = 1 - fraction;
        if (fraction > 0 && fraction < 1) window.GlassSound?.trace(path, length * fraction, scale);
        else if (fraction === 1) window.GlassSound?.lift();
        if (filled) path.style.fillOpacity = fraction ** 2;
      });
      total += Math.min(2, length * scale * .08); // The tip lifts between strokes.
    }

    function word(text, parent, font, transform) {
      const holder = span('pen-word'), baseline = span('pen-baseline'), copy = span('pen-copy');
      const letters = svg('svg');
      letters.setAttribute('class', 'pen-glyphs');
      letters.setAttribute('viewBox', '0 0 1000 1000');
      letters.setAttribute('aria-hidden', 'true');
      copy.textContent = text;
      baseline.append(letters);
      holder.append(baseline, copy);
      parent.append(holder);
      let x = 0;
      const written = transform === 'capitalize' ? text[0].toUpperCase() + text.slice(1) : text;
      for (const ch of written) {
        const [advance, ...lifts] = window.GlassPenAlphabet[ch];
        for (const lift of lifts) {
          const path = svg('path');
          path.setAttribute('d', lift);
          path.setAttribute('transform', 'translate(' + x + ' 0)');
          letters.append(path);
          trace(path, font / 1000);
        }
        x += advance;
      }
      // Let the finished word settle onto its native font raster as the hand
      // leaves it, keeping the original lettering and spacing on the pane.
      record(font * .16, fraction => {
        copy.style.opacity = fraction;
        letters.style.opacity = 1 - fraction;
      });
    }

    function writeText(node) {
      const parent = node.parentElement, style = getComputedStyle(parent);
      if (!node.textContent.trim() || !parent.getClientRects().length) return;
      // Leave unsupported glyphs to the native layout and font fallback.
      if ([...node.textContent].some(ch => !/\s/.test(ch) && !window.GlassPenAlphabet[ch])) return;
      const run = span('pen-run');
      node.replaceWith(run);
      cleanup.push(() => { if (run.isConnected) run.replaceWith(node); });
      if (parent.classList.contains('clock')) {
        parent.style.setProperty('--clock-dot', '0');
        record(2, value => parent.style.setProperty('--clock-dot', value));
        cleanup.push(() => parent.style.removeProperty('--clock-dot'));
      }
      for (const part of node.textContent.split(/(\s+)/).filter(Boolean)) {
        if (/^\s/.test(part)) run.append(document.createTextNode(part));
        else word(part, run, parseFloat(style.fontSize), style.textTransform);
      }
    }

    // Each move command is a real pen lift. A relative move starts at the
    // preceding contour's endpoint; SVG dash patterns otherwise restart all
    // subpaths at once (noticeable on the little sun and snowflake).
    function contours(source, group, scale) {
      let end = {x: 0, y: 0}, last;
      for (const d of (source.getAttribute('d') || '').match(/[Mm][^Mm]*/g) || []) {
        const path = source.cloneNode(false);
        path.removeAttribute('id');
        path.removeAttribute('marker-end');
        path.setAttribute('d', d[0] === 'm' ? 'M' + end.x + ' ' + end.y + d : d);
        group.append(path);
        const length = path.getTotalLength();
        if (length) {
          end = path.getPointAtLength(length);
          last = path;
          trace(path, scale);
        }
      }
      const marker = source.getAttribute('marker-end');
      if (!marker || !last) return;
      const tip = document.getElementById(marker.slice(5, -1));
      if (!tip) return;
      const before = last.getPointAtLength(Math.max(0, last.getTotalLength() - .2));
      const angle = Math.atan2(end.y - before.y, end.x - before.x) * 180 / Math.PI;
      const head = svg('g');
      head.setAttribute('transform', 'translate(' + end.x + ' ' + end.y + ') rotate(' + angle
        + ') translate(' + -tip.refX.baseVal.value + ' ' + -tip.refY.baseVal.value + ')');
      group.append(head);
      for (const path of tip.querySelectorAll('path')) contours(path, head, scale);
    }

    function writeIcon(icon) {
      if (icon.matches('.link-underline') || !icon.clientWidth) return;
      const use = icon.querySelector(':scope > use');
      const symbol = use && document.getElementById((use.getAttribute('href') || '').slice(1));
      const source = symbol || icon;
      const paths = source.querySelectorAll(':scope > path');
      if (!paths.length) return;
      const group = svg(symbol ? 'svg' : 'g');
      group.setAttribute('aria-hidden', 'true');
      if (symbol) {
        // A symbol has its own viewport inside <use>. Keep the outer SVG's
        // coordinate system intact, including its fractional device pixels.
        group.setAttribute('viewBox', symbol.getAttribute('viewBox'));
        group.style.cssText = 'width:100%;height:100%;transform:none';
      }
      icon.append(group);
      cleanup.push(() => group.remove());
      const matrix = group.getScreenCTM();
      const scale = Math.hypot(matrix.a, matrix.b);
      for (const path of paths) contours(path, group, scale);
      const originals = use ? [use] : Array.from(paths);
      for (const original of originals) {
        const visibility = original.style.visibility;
        original.style.visibility = 'hidden';
        cleanup.push(() => { original.style.visibility = visibility; });
      }
      record(1, fraction => {
        group.style.display = fraction === 1 ? 'none' : '';
        for (const original of originals) original.style.visibility = fraction === 1 ? '' : 'hidden';
      });
    }

    try {
      // Snapshot the native markup before installing temporary, inert pen paths.
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
          if (node instanceof SVGSVGElement) return NodeFilter.FILTER_ACCEPT;
          return node.namespaceURI === ns ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        },
      });
      const marks = [];
      while (walker.nextNode()) marks.push(walker.currentNode);
      if (element.matches('.monogram, .ridge-note')) {
        // Write the initials before circling them, and the label before its arrow.
        marks.sort((a, b) => Number(a instanceof SVGSVGElement) - Number(b instanceof SVGSVGElement));
      }
      for (const mark of marks) {
        if (mark.nodeType === Node.TEXT_NODE) writeText(mark);
        else writeIcon(mark);
      }
      if (element.classList.contains('conditions')) {
        // Forecast or clock updates supersede this brief sketch. Release the
        // current, live DOM immediately if a new reading arrives mid-stroke.
        const observer = new MutationObserver(finish);
        for (const field of element.querySelectorAll('.clock, .weather-report')) observer.observe(field, {childList: true});
        const symbol = element.querySelector('#weather-symbol');
        if (symbol) observer.observe(symbol, {attributes: true, attributeFilter: ['href']});
        cleanup.push(() => observer.disconnect());
      }
    } catch (error) {
      finish();
      throw error;
    }

    return {finish, draw(fraction) {
      if (fraction >= 1) return finish();
      if (finished) return;
      const ink = total * fraction;
      for (const stroke of strokes) {
        const local = Math.max(0, Math.min(1, (ink - stroke.start) / stroke.length));
        if (local !== stroke.previous) {
          stroke.paint(local);
          stroke.previous = local;
        }
      }
    }};
  }
  window.GlassPenMarks = {prepare};
})();
