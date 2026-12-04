// The family timeline publishes each year at /YYYY. Its enlarged view keeps its native touch controls.
(() => {
  const pickup = document.getElementById('sill-gameboy');
  if (!pickup || !window.HTMLDialogElement?.prototype.showModal) return;

  const firstYear = 2016;
  // The timeline resolves a year beyond its published scenes to its latest scene.
  const lastYear = new Date().getUTCFullYear();
  const family = 'https://lumarie.family/';
  // Evan-Amos, public domain: https://commons.wikimedia.org/wiki/File:Game-Boy-Original.jpg
  const faceUrl = '/glass/game-boy-dmg.jpg';
  function warmFace() { new Image().src = faceUrl; }
  pickup.addEventListener('pointerenter', warmFace, { once: true });
  pickup.addEventListener('focus', warmFace, { once: true });
  pickup.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (document.querySelector('.gb-dialog[open]')) return;
    let year = firstYear;
    const dialog = document.createElement('dialog');
    dialog.className = 'gb-dialog';
    dialog.setAttribute('aria-label', 'Game Boy with the Lumarie family timeline');
    dialog.innerHTML = `
      <svg width="0" height="0" class="gb-stencil" aria-hidden="true" focusable="false">
        <defs><clipPath id="gb-outline" clipPathUnits="objectBoundingBox">
          <path transform="scale(.001666667 .001041667)" d="M24 49 Q24 36 35 29 L52 18 Q62 13 85 12 L103 12 Q112 4 125 8 L138 13 L550 37 Q579 38 581 56 L580 465 L577 480 L577 635 L575 651 L577 836 C578 863 566 882 546 896 C521 925 479 948 436 947 L42 915 Q27 913 27 892 L24 83 L28 77 L24 74 Z"/>
        </clipPath>
        </defs>
      </svg>
      <div class="gb-shell">
        <img class="gb-face" src="${faceUrl}" width="900" height="1440" alt="" draggable="false">
        <span class="gb-led" aria-hidden="true"></span>
        <div class="gb-screen">
          <iframe title="Lumarie family timeline" tabindex="-1" inert></iframe>
          <button type="button" class="gb-screen-touch" aria-label="Enlarge the family timeline" title="Enlarge screen"></button>
        </div>
        <div class="gb-pad" role="group" aria-label="Timeline years">
          <button type="button" data-year="first" aria-label="First year" title="First year"></button>
          <button type="button" data-year="previous" aria-label="Previous year" title="Previous year"></button>
          <button type="button" data-year="next" aria-label="Next year" title="Next year"></button>
          <button type="button" data-year="last" aria-label="Last year" title="Last year"></button>
        </div>
        <div class="gb-ab">
          <button type="button" class="gb-b" data-close title="Put down" aria-label="B: Put down"></button>
          <button type="button" class="gb-a" data-enlarge title="Enlarge screen" aria-label="A: Enlarge screen"></button>
        </div>
        <div class="gb-pills">
          <button type="button" class="gb-select" title="Show original colors" aria-label="Show original colors" aria-pressed="false"></button>
          <button type="button" data-enlarge title="Enlarge screen" aria-label="Start: Enlarge screen"></button>
        </div>
      </div>
      <div class="gb-actions">
        <button type="button" data-close autofocus>Put down</button>
        <button type="button" class="gb-size">Enlarge screen</button>
        <a href="https://lumarie.family/" target="_blank" rel="noopener noreferrer" aria-label="Open lumarie.family in a new tab">lumarie.family ↗</a>
      </div>
      <span class="gb-announce" aria-live="polite"></span>`;

    const shell = dialog.querySelector('.gb-shell');
    const face = dialog.querySelector('.gb-face');
    const screen = dialog.querySelector('iframe');
    const touch = dialog.querySelector('.gb-screen-touch');
    const size = dialog.querySelector('.gb-size');
    const colors = dialog.querySelector('.gb-select');
    const link = dialog.querySelector('a');
    const announcement = dialog.querySelector('.gb-announce');
    const putDown = dialog.querySelector('.gb-actions [data-close]');

    function tune(nextYear) {
      year = Math.max(firstYear, Math.min(lastYear, nextYear));
      const destination = family + year;
      // Stay on the window's history entry while paging through the cartridge.
      if (screen.hasAttribute('src')) screen.contentWindow.location.replace(destination);
      else screen.src = destination;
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

    dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (event.target === dialog || button?.hasAttribute('data-close')) dialog.close();
      else if (button?.dataset.year) changeYear(button.dataset.year);
      else if (button === touch || button === size || button?.hasAttribute('data-enlarge')) changeSize();
      else if (button === colors) colors.setAttribute('aria-pressed', String(shell.toggleAttribute('data-color')));
    });
    dialog.addEventListener('keydown', event => {
      // The window underneath also listens for drawing and settings shortcuts.
      event.stopPropagation();
      if (dialog.hasAttribute('data-expanded') || event.metaKey || event.ctrlKey || event.altKey) return;
      const direction = { ArrowUp: 'first', ArrowLeft: 'previous', ArrowRight: 'next', ArrowDown: 'last' }[event.key];
      if (direction) {
        event.preventDefault();
        changeYear(direction);
      }
    });
    // Some browsers return keyboard focus from a child frame to the dialog itself.
    dialog.addEventListener('focus', () => putDown.focus({ preventScroll: true }));
    dialog.addEventListener('close', () => {
      dialog.remove();
      pickup.focus({ preventScroll: true });
    }, { once: true });

    document.body.append(dialog);
    dialog.showModal();
    tune(year);
    face.decode().then(() => { dialog.dataset.faceReady = ''; }).catch(() => {
      if (!dialog.open) return;
      if (!dialog.hasAttribute('data-expanded')) changeSize();
      size.hidden = true;
      putDown.focus({ preventScroll: true });
    });
  });
})();
