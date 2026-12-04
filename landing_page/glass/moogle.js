(() => {
  'use strict';
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function plushBody(width, height, homeX, bounds) {
    const sole = height * .36;
    const gravity = 1450 + height * 6;
    const inertia = .074 * (width ** 2 + height ** 2);
    // Soft contact patches on the actual silhouette: both stuffed feet, belly,
    // cheeks, ears and pom. Their contact lever arms let the toy rock and tip.
    const pads = [[.205, 1, .14], [.76, 1, .16], [.46, .755, .245],
      [.375, .41, .225], [.626, .47, .226], [.329, .15, .087],
      [.845, .275, .076], [.802, .112, .126]].map(([u, v, size]) => ({
      x: (u - .5) * width, y: (v - .64) * height - (v === 1 ? size * width : 0), radius: size * width,
    }));
    let quiet = 0, compressionSpeed = 0;
    const body = {width, height, x: homeX, y: bounds.floor - sole, vx: 0, vy: 0, angle: 0,
      spin: 0, gripX: 0, gripY: 0, squash: 0, asleep: true, grab, release, step, place, hit};

    // The link retains its accessible tap target. A physical grip must land on
    // fabric, including the little wings, rather than the clear image corners.
    function hit(x, y, slop) {
      const dx = x - body.x, dy = y - body.y;
      const c = Math.cos(body.angle), s = Math.sin(body.angle);
      const u = c * dx + s * dy, v = c * dy - s * dx;
      return pads.some(p => Math.hypot(u - p.x, v - p.y) <= p.radius + slop)
        || Math.hypot((u / width + .395) * width, (v / height + .07) * height * .7) < .12 * width + slop
        || Math.hypot((u / width - .37) * width, (v / height - .005) * height) < .12 * width + slop
        || (Math.abs(u) < .37 * width && v > -.36 * height && v < .28 * height);
    }

    function grab(x, y) {
      const c = Math.cos(body.angle), s = Math.sin(body.angle);
      const dx = x - body.x, dy = y - body.y;
      body.gripX = c * dx + s * dy;
      body.gripY = c * dy - s * dx;
      quiet = 0;
      body.asleep = false;
    }

    function arm() {
      const c = Math.cos(body.angle), s = Math.sin(body.angle);
      return {x: c * body.gripX - s * body.gripY, y: s * body.gripX + c * body.gripY};
    }

    // Solve the two-axis pin joint at the point the fingers touched. Applying an
    // impulse here moves the body and rotates the stuffing around the pin.
    function pinVelocity(r, vx, vy) {
      const dx = vx - (body.vx - body.spin * r.y), dy = vy - (body.vy + body.spin * r.x);
      const torque = (r.x * dy - r.y * dx) / (inertia + r.x * r.x + r.y * r.y);
      body.vx += dx + r.y * torque;
      body.vy += dy - r.x * torque;
      body.spin += torque;
    }

    function release(motion) {
      pinVelocity(arm(), motion.vx, motion.vy);
      body.asleep = false;
    }

    function place(hand) {
      body.angle = body.spin = body.vx = body.vy = body.squash = compressionSpeed = 0;
      if (hand) body.x = clamp(hand.x - body.gripX, bounds.left + width / 2, bounds.right - width / 2);
      const floor = bounds.ledges.reduce((y, ledge) =>
        body.x >= ledge.left && body.x <= ledge.right ? Math.min(y, ledge.y) : y, bounds.floor);
      body.y = hand ? clamp(hand.y - body.gripY, bounds.top + height - sole, floor - sole) : floor - sole;
      body.asleep = !hand;
    }

    // Normal and friction impulses share the contact patch. A toe catching the
    // corner of a cover therefore turns the body instead of lifting it whole.
    function contact(rx, ry, nx, ny, depth) {
      const lever = rx * ny - ry * nx, mass = 1 + lever * lever / inertia;
      const normal = (body.vx - body.spin * ry) * nx + (body.vy + body.spin * rx) * ny;
      if (normal < 0) {
        const impulse = -(normal < -95 ? 1.085 : 1) * normal / mass;
        const tangent = -(body.vx - body.spin * ry) * ny + (body.vy + body.spin * rx) * nx;
        const tLever = rx * nx + ry * ny;
        const friction = clamp(-tangent / (1 + tLever * tLever / inertia), -.68 * impulse, .68 * impulse);
        body.vx += nx * impulse - ny * friction;
        body.vy += ny * impulse + nx * friction;
        body.spin += (lever * impulse + tLever * friction) / inertia;
        if (normal < -65) compressionSpeed = Math.max(compressionSpeed, Math.min(6, -normal / 110));
      }
      const repair = .8 * Math.max(0, depth - .03) / mass;
      body.x += nx * repair;
      body.y += ny * repair;
      body.angle += lever * repair / inertia;
    }

    function collide() {
      const c = Math.cos(body.angle), s = Math.sin(body.angle);
      for (const pad of pads) {
        pad.rx = c * pad.x - s * pad.y;
        pad.ry = s * pad.x + c * pad.y;
        const x = body.x + pad.rx, y = body.y + pad.ry, r = pad.radius;
        if (x - r < bounds.left) contact(pad.rx - r, pad.ry, 1, 0, bounds.left - x + r);
        if (x + r > bounds.right) contact(pad.rx + r, pad.ry, -1, 0, x + r - bounds.right);
        if (y - r < bounds.top) contact(pad.rx, pad.ry - r, 0, 1, bounds.top - y + r);
      }

      // Use the combined support beneath the stuffing. Two feet touching at
      // once share the landing impulse, rather than kicking the body sideways.
      function surface(y, left, right) {
        let first = Infinity, last = -Infinity, depth = -.42;
        for (const pad of pads) {
          const x = body.x + pad.rx, cy = body.y + pad.ry;
          const bottom = cy + pad.radius - y;
          if (bottom < -.42 || x + pad.radius < left || x - pad.radius > right) continue;
          const side = Math.min(x - left, right - x);
          if (side >= 0 && cy - y <= side) {
            first = Math.min(first, pad.rx); last = Math.max(last, pad.rx);
            depth = Math.max(depth, bottom);
          } else {
            const dx = x <= (left + right) / 2 ? x - left : x - right, dy = Math.min(0, cy - y);
            const distance = Math.hypot(dx, dy);
            if (distance > pad.radius) continue;
            const nx = dy ? dx / distance : (x <= (left + right) / 2 ? -1 : 1);
            const ny = dy ? dy / distance : 0;
            contact(pad.rx - nx * pad.radius, pad.ry - ny * pad.radius, nx, ny,
              side > 0 ? pad.radius + side : pad.radius - distance);
          }
        }
        if (first > last) return false;
        const slow = Math.abs(body.spin) * width < 12;
        const rx = slow ? clamp(0, first, last) : body.spin > 0 ? last : first;
        contact(rx, y - body.y, 0, -1, depth);
        return true;
      }

      let supported = surface(bounds.floor, -Infinity, Infinity);
      for (const ledge of bounds.ledges) supported = surface(ledge.y, ledge.left, ledge.right) || supported;
      return supported;
    }

    function step(dt, hand) {
      if (!dt) return;
      const x = body.x, y = body.y, angle = body.angle;
      body.vy += gravity * dt;
      body.spin *= Math.exp(-(hand ? 8 : .65) * dt);
      if (hand) {
        const r = arm(), ex = hand.x - body.x - r.x, ey = hand.y - body.y - r.y;
        pinVelocity(r, (hand.vx || 0) + 24 * ex, (hand.vy || 0) + 24 * ey);
      }
      body.vx = clamp(body.vx, -1900, 1900);
      body.vy = clamp(body.vy, -1900, 1900);
      body.spin = clamp(body.spin, -15, 15);
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      body.angle += body.spin * dt;
      if (hand) {
        const r = arm();
        body.x = hand.x - r.x; body.y = hand.y - r.y;
      }
      let supported = false;
      for (let i = 0; i < 3; i++) supported = collide() || supported;
      compressionSpeed += (-640 * body.squash - 33 * compressionSpeed) * dt;
      body.squash = clamp(body.squash + compressionSpeed * dt, 0, .13);
      if (supported) body.spin *= Math.exp(-1.7 * dt);
      const drift = Math.hypot(body.x - x, body.y - y) + width * .5 * Math.abs(body.angle - angle);
      // Soft contact patches can exchange small opposing impulses even after
      // the pose is still. Sleep on observed motion, including the rotation.
      quiet = !hand && supported && drift < dt * 5 && Math.hypot(body.vx, body.vy) < 16
        && body.squash < .002 ? quiet + dt : 0;
      body.asleep = quiet > .12;
      if (body.asleep) body.spin = body.vx = body.vy = body.squash = compressionSpeed = 0;
    }
    return body;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = {plushBody};
  if (typeof document === 'undefined') return;
  const toy = document.getElementById('sill-moogle');
  if (!toy) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const frameStep = 1000 / 120;
  let body, homeX, homeY, frame = 0, stamp = 0, held = false, press = null, suppressClick = false;

  function measure() {
    // Clear the previous translation before measuring a new orientation.
    toy.removeAttribute('style');
    const rect = toy.getBoundingClientRect();
    const photo = getComputedStyle(toy, '::before');
    const height = parseFloat(photo.height);
    const [w, h] = photo.aspectRatio.split('/').map(Number);
    const width = Math.min(rect.width, height * w / h);
    const shelf = toy.parentElement.getBoundingClientRect();
    const floor = rect.bottom - parseFloat(getComputedStyle(toy).paddingBottom);
    const ledges = Array.from(toy.parentElement.querySelectorAll('.sill-prop'))
      .filter(el => el !== toy).map(el => {
        const r = el.getBoundingClientRect();
        const image = getComputedStyle(el, '::before');
        const height = parseFloat(image.height);
        const inset = (r.width - parseFloat(image.width)) / 2 + Math.min(10, r.width * .12);
        return {left: r.left + inset, right: r.right - inset,
          y: r.bottom - parseFloat(getComputedStyle(el).paddingBottom) - height * .64};
      });
    homeX = rect.left + rect.width / 2;
    homeY = floor - height * .36;
    body = plushBody(width, height, homeX, {left: Math.min(rect.left, shelf.left),
      right: shelf.right, top: toy.closest('.window').getBoundingClientRect().top, floor, ledges});
  }

  function paint(now) {
    const dx = body.x - homeX, dy = body.y - homeY;
    const height = Math.max(0, -dy);
    toy.style.transform = 'translate(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px)';
    toy.style.setProperty('--plush-angle', body.angle.toFixed(4) + 'rad');
    toy.style.setProperty('--plush-squash', body.squash.toFixed(3));
    toy.style.setProperty('--plush-height', height.toFixed(1) + 'px');
    toy.style.setProperty('--plush-air', Math.min(1, height / 95).toFixed(3));
    toy.toggleAttribute('data-moving', held || !body.asleep);
    toy.toggleAttribute('data-placed', body.asleep && (Math.abs(dx) > 1 || Math.abs(body.angle) > .02));
    window.GlassPlushArt?.(toy, {...body, hand: held, now});
  }

  function handAt(time) {
    const samples = press.samples;
    // Interpolate between actual input samples, even when several arrived
    // during a single paint. Do not extrapolate past a hand that has stopped.
    for (let i = samples.length - 1; i > 0; i--) {
      const a = samples[i - 1], b = samples[i];
      if (time < a.time) continue;
      if (time > b.time || b.time === a.time) return {x: b.x, y: b.y, vx: 0, vy: 0};
      const duration = Math.max(.1, b.time - a.time);
      const t = clamp((time - a.time) / duration, 0, 1);
      return {x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y),
        vx: (b.x - a.x) * 1000 / duration, vy: (b.y - a.y) * 1000 / duration};
    }
    return samples[0];
  }

  function advance(now) {
    stamp = Math.max(stamp, now - 80);
    while (stamp + frameStep <= now) {
      stamp += frameStep;
      body.step(frameStep / 1000, held ? handAt(stamp) : null);
    }
  }

  function tick(now) {
    advance(now);
    paint(now);
    frame = body.asleep ? 0 : requestAnimationFrame(tick);
  }

  function schedule(now) {
    if (!reduced.matches && !frame) {
      stamp = now;
      frame = requestAnimationFrame(tick);
    }
  }

  function startGrip() {
    if (!press?.onFabric || held) return;
    const now = performance.now();
    if (frame) advance(now);
    body.grab(press.start.x, press.start.y);
    held = suppressClick = true;
    schedule(press.start.time);
  }

  function sample(event, now) {
    const samples = press.samples;
    const add = (point, time) => {
      const next = {x: point.clientX, y: point.clientY, time};
      const last = samples[samples.length - 1];
      if (time < last.time) return;
      if (time === last.time && last !== press.start) samples[samples.length - 1] = next;
      else samples.push(next);
    };
    for (const p of event.getCoalescedEvents?.() || []) add(p, now + p.timeStamp - event.timeStamp);
    add(event, now);
    while (samples.length > 2 && now - samples[1].time > 85) samples.shift();
  }

  function releaseSpeed(now) {
    // A short trailing window rejects event-to-event noise. A stationary hold
    // naturally ages movement out, while a one-frame flick still has momentum.
    const samples = press.samples, last = samples[samples.length - 1];
    const first = now - samples[0].time <= 65 ? samples[0] : handAt(now - 65);
    const dt = Math.max(10, Math.min(65, now - samples[0].time)) / 1000;
    return {vx: clamp((last.x - first.x) / dt, -1800, 1800),
      vy: clamp((last.y - first.y) / dt, -1800, 1800)};
  }

  toy.addEventListener('pointerdown', event => {
    if (!event.isPrimary || press) return;
    suppressClick = false;
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (!body) measure();
    const start = {x: event.clientX, y: event.clientY, time: performance.now()};
    const onFabric = body.hit(start.x, start.y, event.pointerType === 'touch' ? 5 : 2);
    press = {id: event.pointerId, start, samples: [start], onFabric,
      timer: onFabric ? setTimeout(startGrip, 220) : 0};
    toy.setPointerCapture(event.pointerId);
  });
  toy.addEventListener('pointermove', event => {
    if (event.pointerId !== press?.id) return;
    const now = performance.now();
    sample(event, now);
    if (!held) {
      if (Math.hypot(event.clientX - press.start.x, event.clientY - press.start.y) < 4) return;
      suppressClick = true;
      startGrip();
      if (!held) return;
    }
    if (reduced.matches) body.place(handAt(now));
    else advance(now);
    paint(now);
  });

  function release(event) {
    if (event.pointerId !== press?.id) return;
    const now = performance.now(), drop = event.type === 'pointerup';
    clearTimeout(press.timer);
    if (held) {
      if (drop) sample(event, now);
      if (reduced.matches) body.place(null);
      else {
        advance(now);
        // Account for the fraction of a frame before pointerup. A complete
        // drag can fit inside an animation frame on a high-rate pointer.
        if (drop) body.step(Math.max(.0001, (now - stamp) / 1000), handAt(now));
        body.release(drop ? releaseSpeed(now) : {vx: 0, vy: 0});
        stamp = now;
      }
      held = false;
      paint(now);
      schedule(now);
    }
    press = null;
  }
  toy.addEventListener('pointerup', release);
  toy.addEventListener('pointercancel', release);
  toy.addEventListener('lostpointercapture', release);
  toy.addEventListener('click', event => {
    if (suppressClick && event.detail !== 0) event.preventDefault();
    suppressClick = false;
  });
  function reset() {
    cancelAnimationFrame(frame);
    clearTimeout(press?.timer);
    if (press && toy.hasPointerCapture(press.id)) toy.releasePointerCapture(press.id);
    frame = 0;
    held = false;
    press = body = null;
    toy.removeAttribute('data-moving');
    toy.removeAttribute('data-placed');
    toy.removeAttribute('style');
    window.GlassPlushArt?.(toy, null);
  }
  window.addEventListener('resize', reset);
  window.addEventListener('pagehide', reset);
  reduced.addEventListener('change', reset);
})();
