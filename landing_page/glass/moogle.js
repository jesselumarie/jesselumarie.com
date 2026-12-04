(() => {
  'use strict';
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function plushBody(width, height, homeX, bounds) {
    const sole = height * .36;
    const gravity = 1200 + height * 6;
    const inertia = (width ** 2 + height ** 2) * .105;
    let gripX = 0, gripY = 0;
    const body = {x: homeX, y: bounds.floor - sole, vx: 0, vy: 0, angle: 0, spin: 0,
      squash: 0, asleep: true, grab, step, place};

    function surface(x) {
      return bounds.ledges.reduce((y, ledge) =>
        x >= ledge.left && x <= ledge.right ? Math.min(y, ledge.y) : y, bounds.floor);
    }

    function grab(x, y) {
      const cos = Math.cos(body.angle), sin = Math.sin(body.angle);
      const dx = x - body.x, dy = y - body.y;
      gripX = clamp(cos * dx + sin * dy, -.46 * width, .46 * width);
      gripY = clamp(cos * dy - sin * dx, -.61 * height, sole);
      body.asleep = false;
    }

    // Direct manipulation for visitors who prefer reduced motion.
    function place(hand) {
      body.angle = body.vx = body.vy = body.spin = body.squash = 0;
      if (hand) body.x = clamp(hand.x - gripX, bounds.left + width / 2, bounds.right - width / 2);
      const floorY = surface(body.x) - sole;
      body.y = hand ? clamp(hand.y - gripY, bounds.top + height - sole, floorY) : floorY;
      body.asleep = !hand;
    }

    function step(dt, hand) {
      const cos = Math.cos(body.angle), sin = Math.sin(body.angle);
      let ax = 0, ay = gravity;
      if (hand) {
        const rx = cos * gripX - sin * gripY, ry = sin * gripX + cos * gripY;
        // Spring acts through the pinched seam. The off-centre force and the
        // speed of the fabric at that point give the loose body its swing.
        const fx = 980 * (hand.x - body.x - rx) - 43 * (body.vx - body.spin * ry);
        const fy = 980 * (hand.y - body.y - ry) - 43 * (body.vy + body.spin * rx);
        ax += fx;
        ay += fy;
        body.spin += (rx * fy - ry * fx) / inertia * dt;
      }
      body.spin = clamp(body.spin * Math.exp(-(hand ? 11 : 1.7) * dt), -13, 13);
      body.vx = clamp(body.vx + ax * dt, -1550, 1550);
      body.vy = clamp(body.vy + ay * dt, -1550, 1550);
      body.angle = Math.atan2(Math.sin(body.angle + body.spin * dt), Math.cos(body.angle + body.spin * dt));
      body.x += body.vx * dt;
      body.y += body.vy * dt;

      const c = Math.cos(body.angle), s = Math.abs(Math.sin(body.angle));
      const radius = Math.abs(c) * width * .48 + s * height * .48;
      const x = clamp(body.x, bounds.left + radius, bounds.right - radius);
      if (x !== body.x) body.vx *= -.12;
      body.x = x;
      const crown = Math.max(c * height * .64, -c * sole) + s * width * .25;
      if (body.y - crown < bounds.top) {
        body.y = bounds.top + crown;
        body.vy = Math.abs(body.vy) * .12;
      }
      // Feet, shoulders and the padded crown can each be the contact point.
      const soleOffset = Math.max(c * sole + s * width * .24,
        -c * height * .52 + s * width * .21, s * width * .46);
      const floor = surface(x);
      body.squash *= Math.exp(-15 * dt);
      const grounded = body.y + soleOffset >= floor;
      if (grounded) {
        body.y = floor - soleOffset;
        if (body.vy > 65) body.squash = Math.max(body.squash, Math.min(.115, body.vy / 4800));
        body.vy = body.vy > 95 ? -body.vy * .105 : Math.min(0, body.vy);
        body.vx *= Math.exp(-10 * dt);
        body.spin -= (110 * body.angle + 14 * body.spin) * dt;
      }
      body.asleep = !hand && grounded && Math.abs(body.vx) < 1 && Math.abs(body.vy) < 1
        && Math.abs(body.spin) < .025 && Math.abs(body.angle) < .008 && body.squash < .001;
      if (body.asleep) place(null);
    }
    return body;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = {plushBody};
  if (typeof document === 'undefined') return;
  const toy = document.getElementById('sill-moogle');
  if (!toy) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let body, homeX, homeY, frame = 0, stamp = 0, hand = null, press = null, suppressClick = false;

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

  function paint() {
    const dx = body.x - homeX, dy = body.y - homeY;
    const height = Math.max(0, -dy);
    toy.style.transform = 'translate(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px)';
    toy.style.setProperty('--plush-angle', body.angle.toFixed(4) + 'rad');
    toy.style.setProperty('--plush-squash', body.squash.toFixed(3));
    toy.style.setProperty('--plush-height', height.toFixed(1) + 'px');
    toy.style.setProperty('--plush-air', Math.min(1, height / 95).toFixed(3));
    toy.toggleAttribute('data-moving', Boolean(hand) || !body.asleep);
    toy.toggleAttribute('data-placed', body.asleep && Math.abs(dx) > 1);
  }

  function tick(now) {
    const duration = Math.min(.1, Math.max(0, (now - stamp) / 1000));
    stamp = now;
    const count = Math.max(1, Math.ceil(duration * 120));
    for (let i = 0; i < count; i++) body.step(duration / count, hand);
    paint();
    frame = body.asleep ? 0 : requestAnimationFrame(tick);
  }

  function moveBody() {
    if (reduced.matches) {
      body.place(hand);
      paint();
    } else if (!frame) {
      stamp = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  toy.addEventListener('pointerdown', event => {
    if (!event.isPrimary) return;
    suppressClick = false;
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (!body) measure();
    press = {id: event.pointerId, x: event.clientX, y: event.clientY};
    toy.setPointerCapture(event.pointerId);
  });
  toy.addEventListener('pointermove', event => {
    if (event.pointerId !== press?.id) return;
    if (!hand) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < 6) return;
      body.grab(press.x, press.y);
      suppressClick = true;
    }
    hand = {x: event.clientX, y: event.clientY};
    moveBody();
  });
  function release(event) {
    if (event.pointerId !== press?.id) return;
    press = null;
    if (hand) {
      hand = null;
      moveBody();
    }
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
    frame = 0;
    hand = press = body = null;
    toy.removeAttribute('data-moving');
    toy.removeAttribute('data-placed');
    toy.removeAttribute('style');
  }
  window.addEventListener('resize', reset);
  window.addEventListener('pagehide', reset);
  reduced.addEventListener('change', reset);
})();
