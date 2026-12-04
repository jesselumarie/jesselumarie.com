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
    const dimmer = document.getElementById('room-dimmer');

    function update() {
      expose();
      rocker.setAttribute('aria-checked', String(mode === 'on'));
      dimmer.value = String(sliderLevel());
      dimmer.setAttribute('aria-valuetext', dimmer.value + '%');
      dimmer.title = 'Room light brightness · ' + dimmer.value + '%';
    }
    function save() {
      try { localStorage.setItem(key, JSON.stringify({level, mode})); } catch {}
    }
    rocker.addEventListener('click', () => {
      mode = mode === 'on' ? 'off' : 'on';
      update();
      save();
    });
    dimmer.addEventListener('input', () => {
      const value = Number(dimmer.value);
      if (value > 0) level = value;
      mode = value > 0 ? 'on' : 'zero';
      update();
    });
    dimmer.addEventListener('change', save);
    update();
    panel.hidden = false;
  }, {once: true});
})();
