// The family timeline publishes each year at /YYYY. Its enlarged view keeps its native touch controls.
(() => {
  const pickup = document.getElementById('sill-gameboy');
  if (!pickup) return;

  // Wrap vertical strips around each cap. The top and its rim travel together
  // while the printed legend and the socket stay on the housing.
  function extrude(cap, outline, heightToWidth = 1) {
    const rim = document.createElement('span');
    rim.className = 'gb-rim';
    rim.setAttribute('aria-hidden', 'true');
    outline.forEach(([x, y], index) => {
      const next = outline[(index + 1) % outline.length];
      const dx = next[0] - x;
      const dy = next[1] - y;
      const length = Math.hypot(dx, dy);
      const side = document.createElement('i');
      side.style.left = next[0] * 100 + '%';
      side.style.top = next[1] / heightToWidth * 100 + '%';
      side.style.width = `calc(${length * 100}% + .45px)`;
      side.style.setProperty('--edge-angle', Math.atan2(-dy, -dx) + 'rad');
      // The outward normal determines how much light reaches this facet.
      const shade = 62 + 25 * (dx * .58 - dy * .81) / length;
      side.style.setProperty('--wall-light', shade.toFixed(1) + '%');
      rim.append(side);
    });
    cap.append(rim);
  }

  function roundedOutline(heightToWidth) {
    const radius = heightToWidth / 2;
    const outline = [];
    for (let i = 0; i < 32; i++) {
      const angle = Math.PI * 2 * i / 32 - Math.PI / 2;
      const center = i < 16 ? 1 - radius : radius;
      outline.push([center + radius * Math.cos(angle), radius * (1 + Math.sin(angle))]);
      // Include the tangent endpoints where each semicircle meets the straight side.
      if (i === 15 && heightToWidth < 1) outline.push([1 - radius, heightToWidth]);
      if (i === 31 && heightToWidth < 1) outline.push([radius, 0]);
    }
    return outline;
  }

  for (const cap of pickup.querySelectorAll('.gb-ab .gb-keycap')) extrude(cap, roundedOutline(1));
  const pillRatio = .2644;
  for (const cap of pickup.querySelectorAll('.gb-pills .gb-keycap')) extrude(cap, roundedOutline(pillRatio), pillRatio);
  const cross = [[.34,0],[.66,0],[.68,.02],[.68,.32],[.98,.32],[1,.34],[1,.66],[.98,.68],[.68,.68],[.68,.98],
    [.66,1],[.34,1],[.32,.98],[.32,.68],[.02,.68],[0,.66],[0,.34],[.02,.32],[.32,.32],[.32,.02]];
  extrude(pickup.querySelector('.gb-rocker'), cross);

  if (!window.HTMLDialogElement?.prototype.showModal) return;

  const firstYear = 2016;
  // The timeline resolves a year beyond its published scenes to its latest scene.
  const lastYear = new Date().getUTCFullYear();
  const family = 'https://lumarie.family/';
  const soundtrack = family + 'assets/audio/you-got-what-i-need-8bit.mp3';
  pickup.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (document.querySelector('.gb-dialog[open]')) return;
    let year = firstYear;
    const dialog = document.createElement('dialog');
    dialog.className = 'gb-dialog';
    dialog.setAttribute('aria-label', 'Game Boy with the Lumarie family timeline');
    dialog.innerHTML = `
      <div class="gb-shell"></div>
      <div class="gb-actions">
        <button type="button" data-close autofocus>Put down</button>
        <button type="button" class="gb-size">Enlarge screen</button>
        <button type="button" class="gb-music" aria-label="Game Boy music" aria-pressed="false" title="Play music"><span aria-hidden="true">♫</span></button>
        <a href="https://lumarie.family/" target="_blank" rel="noopener noreferrer" aria-label="Open lumarie.family in a new tab">lumarie.family ↗</a>
      </div>
      <audio src="${soundtrack}" preload="none" loop></audio>
      <span class="gb-announce" aria-live="polite"></span>`;

    const shell = dialog.querySelector('.gb-shell');
    // The same molded parts appear on the shelf and in hand. Only the held
    // copy has working controls, keeping the shelf a single link.
    const model = pickup.querySelector('.gb-model').cloneNode(true);
    model.removeAttribute('aria-hidden');
    for (const cap of model.querySelectorAll('.gb-key')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = cap.className;
      Object.assign(button.dataset, cap.dataset);
      button.setAttribute('aria-label', cap.dataset.label);
      button.title = cap.dataset.label;
      button.append(...cap.childNodes);
      cap.replaceWith(button);
    }
    shell.append(pickup.querySelector('.gb-sill-edge').cloneNode(), model);
    const pad = model.querySelector('.gb-pad');
    pad.setAttribute('role', 'group');
    pad.setAttribute('aria-label', 'Timeline years');
    const lcd = model.querySelector('.gb-screen');
    lcd.innerHTML = `
      <iframe title="Lumarie family timeline" tabindex="-1" inert></iframe>
      <button type="button" class="gb-screen-touch" aria-label="Enlarge the family timeline" title="Enlarge screen"></button>`;
    const screen = lcd.querySelector('iframe');
    const touch = lcd.querySelector('button');
    const size = dialog.querySelector('.gb-size');
    const colors = dialog.querySelector('.gb-select');
    const music = dialog.querySelector('.gb-music');
    const audio = dialog.querySelector('audio');

    function showMusicState(playing) {
      music.setAttribute('aria-pressed', String(playing));
      music.title = playing ? 'Pause music' : 'Play music';
    }

    function playMusic() {
      // Call play directly in the user gesture; an iframe load cannot inherit it reliably.
      void audio.play().catch(() => showMusicState(false));
    }

    audio.addEventListener('playing', () => showMusicState(true));
    for (const event of ['pause', 'error', 'ended']) {
      audio.addEventListener(event, () => showMusicState(false));
    }
    colors.setAttribute('aria-pressed', 'false');
    const link = dialog.querySelector('a');
    const announcement = dialog.querySelector('.gb-announce');
    const putDown = dialog.querySelector('.gb-actions [data-close]');

    function tune(nextYear) {
      year = Math.max(firstYear, Math.min(lastYear, nextYear));
      const destination = family + year;
      // Stay on the window's history entry while paging through the cartridge.
      const embedded = destination + '?embed=gameboy';
      if (screen.hasAttribute('src')) screen.contentWindow.location.replace(embedded);
      else screen.src = embedded;
      link.href = destination;
      announcement.textContent = year === lastYear ? 'Latest family scene' : 'Family timeline, ' + year;
    }

    function changeYear(direction) {
      const next = { first: firstYear, previous: year - 1, next: year + 1, last: lastYear }[direction];
      if (next >= firstYear && next <= lastYear && next !== year) tune(next);
    }

    function changeSize() {
      const expanded = dialog.toggleAttribute('data-expanded');
      screen.inert = !expanded;
      screen.tabIndex = expanded ? 0 : -1;
      size.textContent = expanded ? 'Back to Game Boy' : 'Enlarge screen';
      // The enlarged site can move through years on its own. Return to the year set on the D-pad.
      if (!expanded) tune(year);
      size.focus({ preventScroll: true });
    }

    // The cover pose is the same in both directions, measured again on
    // return in case the phone turned while the console was in hand.
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let flight;
    function carry(down) {
      if (still.matches) {
        if (down) dialog.close();
        return;
      }
      dialog.dataset.carry = down ? 'down' : 'up';
      if (flight) {
        flight.reverse();
        return;
      }
      const resting = pickup.querySelector('.gb-sill-case').getBoundingClientRect();
      const held = shell.getBoundingClientRect();
      const x = resting.left + resting.width / 2 - held.left - held.width / 2;
      const y = resting.top + resting.height * .27 - held.top - held.height / 2;
      const scale = resting.width * .58 / held.width;
      flight = shell.animate([
        {transform: `translate(${x}px,${y}px) scale(${scale})`, '--gb-tilt': 1},
        {transform: 'translate(0,0) scale(1)', '--gb-tilt': 0},
      ], {duration: 490, easing: 'cubic-bezier(.32,.05,.18,1)', direction: down ? 'reverse' : 'normal', fill: 'both'});
      flight.onfinish = () => {
        if (dialog.dataset.carry === 'down') dialog.close();
        flight.cancel();
        flight = null;
        delete dialog.dataset.carry;
      };
    }

    function lower() {
      if (dialog.dataset.carry === 'down') return;
      audio.pause();
      dialog.removeAttribute('data-expanded');
      carry(true);
    }
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      lower();
    });
    dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (event.target === dialog || button?.hasAttribute('data-close')) lower();
      else if (dialog.dataset.carry) return;
      else if (button?.dataset.year) changeYear(button.dataset.year);
      else if (button === touch || button === size || button?.hasAttribute('data-enlarge')) changeSize();
      else if (button === music) {
        if (audio.paused) playMusic();
        else audio.pause();
      } else if (button === colors) colors.setAttribute('aria-pressed', String(shell.toggleAttribute('data-color')));
    });
    // Keep the pressed direction under the pointer while the rocker tilts.
    // Dragging off the key releases it, just like an ordinary button.
    pad.addEventListener('pointerdown', event => {
      const key = event.target.closest('button[data-year]');
      if (key && event.button === 0 && event.isPrimary) key.setPointerCapture(event.pointerId);
    });
    pad.addEventListener('pointermove', event => {
      const key = event.target.closest('button[data-year]');
      if (!key?.hasPointerCapture(event.pointerId)) return;
      const {left, right, top, bottom} = key.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
        key.releasePointerCapture(event.pointerId);
      }
    });
    const arrows = { ArrowUp: 'first', ArrowLeft: 'previous', ArrowRight: 'next', ArrowDown: 'last' };
    function clearPad() {
      pad.querySelector('[data-held]')?.removeAttribute('data-held');
    }
    dialog.addEventListener('keydown', event => {
      // The window underneath also listens for drawing and settings shortcuts.
      event.stopPropagation();
      if (dialog.hasAttribute('data-expanded') || event.metaKey || event.ctrlKey || event.altKey) return;
      const direction = arrows[event.key];
      if (direction) {
        event.preventDefault();
        clearPad();
        pad.querySelector(`[data-year="${direction}"]`).setAttribute('data-held', '');
        changeYear(direction);
      }
    });
    dialog.addEventListener('keyup', event => {
      if (arrows[event.key]) pad.querySelector(`[data-year="${arrows[event.key]}"]`)?.removeAttribute('data-held');
    });
    dialog.addEventListener('focusout', clearPad);
    window.addEventListener('blur', clearPad);

    if (!still.matches) {
      model.addEventListener('pointermove', event => {
        if (event.pointerType !== 'mouse' || dialog.hasAttribute('data-expanded')) return;
        const bounds = model.getBoundingClientRect();
        const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
        model.style.setProperty('--gb-glint-x', (18 + 24 * fraction).toFixed(1) + '%');
      });
      model.addEventListener('pointerleave', () => model.style.removeProperty('--gb-glint-x'));
    }
    // Some browsers return keyboard focus from a child frame to the dialog itself.
    dialog.addEventListener('focus', () => putDown.focus({ preventScroll: true }));
    dialog.addEventListener('close', () => {
      window.removeEventListener('blur', clearPad);
      audio.pause();
      dialog.remove();
      pickup.focus({ preventScroll: true });
    }, { once: true });

    document.body.append(dialog);
    dialog.showModal();
    carry(false);
    playMusic();
    tune(year);
  });
})();
