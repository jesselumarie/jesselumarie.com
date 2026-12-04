// Apply the remembered exposure before the browser can paint the window.
(() => {
  const key = 'jl-glass-room-light';
  let level = 100;
  // Switching the rocker off leaves the physical slider in place.
  let mode = 'on';
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Number.isInteger(saved?.level) && saved.level > 0 && saved.level <= 100 &&
        ['on', 'off', 'zero'].includes(saved.mode)) {
      level = saved.level;
      mode = saved.mode;
    }
  } catch {}

  const sliderLevel = () => mode === 'zero' ? 0 : level;
  function expose() {
    const style = document.documentElement.style;
    style.setProperty('--room-level', String(mode === 'on' ? level / 100 : 0));
    style.setProperty('--dimmer-position', String(sliderLevel() / 100));
  }
  expose();

  document.addEventListener('readystatechange', () => {
    const panel = document.getElementById('room-light');
    const rocker = document.getElementById('room-switch');
    const pull = document.getElementById('room-pull');
    const dimmers = [document.getElementById('room-dimmer'), document.getElementById('notepad-dimmer')];

    function update() {
      expose();
      rocker.setAttribute('aria-checked', String(mode === 'on'));
      pull.setAttribute('aria-checked', String(mode === 'on'));
      for (const dimmer of dimmers) {
        dimmer.value = String(sliderLevel());
        dimmer.setAttribute('aria-valuetext', dimmer.value + '%');
        dimmer.title = 'Room light brightness · ' + dimmer.value + '%';
      }
    }
    function save() {
      try { localStorage.setItem(key, JSON.stringify({level, mode})); } catch {}
    }
    function toggle() {
      mode = mode === 'on' ? 'off' : 'on';
      update();
      save();
    }
    rocker.addEventListener('click', toggle);
    for (const dimmer of dimmers) {
      dimmer.addEventListener('input', () => {
        const value = Number(dimmer.value);
        if (value > 0) level = value;
        mode = value > 0 ? 'on' : 'zero';
        update();
      });
      dimmer.addEventListener('change', save);
    }

    // The simple button works while the homepage chain renderer is loading.
    pull.addEventListener('click', toggle);
    function mountPull() {
      if (!window.mountLampPull || !pull.offsetWidth) return;
      const wire = document.getElementById('pull-wire');
      const beads = document.getElementById('pull-beads').querySelectorAll('circle');
      pull.removeEventListener('click', toggle);
      window.removeEventListener('resize', mountPull);
      window.mountLampPull(pull, toggle, () => mode === 'on', points => {
        wire.setAttribute('points', points.map(p => p.x.toFixed(2) + ',' + p.y.toFixed(2)).join(' '));
        points.forEach((point, i) => {
          beads[i].setAttribute('cx', point.x);
          beads[i].setAttribute('cy', point.y);
        });
        const weight = beads[beads.length - 1];
        const tip = points[points.length - 1];
        weight.setAttribute('cx', tip.x);
        weight.setAttribute('cy', tip.y + 1.2);
      });
    }
    update();
    panel.hidden = pull.hidden = false;
    document.addEventListener('DOMContentLoaded', () => {
      window.addEventListener('resize', mountPull);
      mountPull();
    }, {once: true});
  }, {once: true});
})();
