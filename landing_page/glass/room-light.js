// Apply the remembered exposure before the browser can paint the window.
(() => {
  const key = 'jl-glass-room-light';
  const root = document.documentElement;
  // A quarter of the seven-dot scale lights two lenses at night.
  const defaultLevel = () => root.dataset.light === 'night' ? 25 : 100;
  let level = defaultLevel();
  let hasSavedLevel = false;
  // The power paddle remembers the last nonzero brightness.
  let mode = 'on';
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Number.isInteger(saved?.level) && saved.level > 0 && saved.level <= 100 &&
        ['on', 'off', 'zero'].includes(saved.mode)) {
      level = saved.level;
      mode = saved.mode;
      hasSavedLevel = true;
    }
  } catch {}

  function expose() {
    root.style.setProperty('--room-level', String(mode === 'on' ? level / 100 : 0));
  }
  expose();

  document.addEventListener('readystatechange', () => {
    const panel = document.getElementById('room-light');
    const rocker = document.getElementById('room-switch');
    const pull = document.getElementById('room-pull');
    const dimmer = document.getElementById('notepad-dimmer');
    const darker = document.getElementById('room-darker');
    const brighter = document.getElementById('room-brighter');
    let skyObserver;
    let pullStart;
    let wasOn = mode === 'on';

    function update(preview = false) {
      expose();
      const on = mode === 'on';
      if (!preview && wasOn !== on) window.GlassHolidays?.power(on);
      wasOn = on;
      rocker.setAttribute('aria-checked', String(on));
      pull.setAttribute('aria-checked', String(on));
      dimmer.value = String(mode === 'zero' ? 0 : level);
      dimmer.setAttribute('aria-valuetext', dimmer.value + '%');
      dimmer.title = 'Room light brightness · ' + dimmer.value + '%';
      const status = mode === 'on' ? level + '% brightness' : 'Room lights off';
      pull.setAttribute('data-brightness', (mode === 'on' ? level : 0) + '%');
      pull.setAttribute('aria-description', status + '. Pull down or tap to switch. Drag or press Left to dim and Right to brighten.');
      darker.setAttribute('aria-description', status);
      brighter.setAttribute('aria-description', status);
    }
    // Temporarily darken the room without saving or overriding a later manual change.
    window.GlassRoom = {
      lightsOut() {
        const previous = mode;
        mode = 'off';
        update(true);
        return () => {
          if (mode !== 'off') return;
          mode = previous;
          update(true);
        };
      },
    };
    function save() {
      try { localStorage.setItem(key, JSON.stringify({level, mode})); } catch {}
    }
    function toggle(event) {
      skyObserver?.disconnect();
      mode = mode === 'on' ? 'off' : 'on';
      update();
      save();
      window.GlassSound?.light?.(mode, event);
    }
    rocker.addEventListener('click', toggle);
    function tick(from, to, event, first) {
      // Seven lenses across the physical dimmer. A sliding control ticks as each one changes.
      if (from !== to && (first || Math.ceil(from * 7 / 100) !== Math.ceil(to * 7 / 100))) {
        window.GlassSound?.light?.('step', event);
      }
    }
    function setBrightness(value, event, first) {
      skyObserver?.disconnect();
      tick(mode === 'on' ? level : 0, value, event, first);
      if (value > 0) level = value;
      mode = value > 0 ? 'on' : 'zero';
      update();
    }
    function stepBrightness(delta, event) {
      const current = mode === 'on' ? level : 0;
      const value = Math.max(0, Math.min(100, current + delta));
      if (value === current) return;
      setBrightness(value, event, true);
      save();
    }
    darker.addEventListener('click', event => stepBrightness(-10, event));
    brighter.addEventListener('click', event => stepBrightness(10, event));
    pull.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      stepBrightness(event.key === 'ArrowLeft' ? -10 : 10, event);
    });
    let sliding = false;
    dimmer.addEventListener('input', event => {
      setBrightness(Number(dimmer.value), event, !sliding);
      sliding = true;
    });
    dimmer.addEventListener('change', () => { sliding = false; save(); });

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
      }, {
        move(dx, event) {
          const first = !pullStart;
          pullStart ??= {level, mode};
          const start = pullStart.mode === 'on' ? pullStart.level : 0;
          // Leave a little slack before changing the light. A 56px sweep spans the scale.
          const travel = Math.sign(dx) * Math.max(0, Math.abs(dx) - 6);
          const next = Math.max(0, Math.min(100, start + Math.round(travel * 2)));
          const nextMode = next === start ? pullStart.mode : next > 0 ? 'on' : 'zero';
          const nextLevel = next || pullStart.level;
          if (mode === nextMode && level === nextLevel) return;
          tick(mode === 'on' ? level : 0, next, event, first);
          mode = nextMode;
          level = nextLevel;
          update();
        },
        finish(cancelled) {
          if (cancelled) {
            ({level, mode} = pullStart);
            update();
          } else if (level !== pullStart.level || mode !== pullStart.mode) {
            skyObserver?.disconnect();
            save();
          }
          pullStart = null;
        },
      });
    }
    if (!hasSavedLevel) {
      level = defaultLevel();
      skyObserver = new MutationObserver(() => {
        const next = defaultLevel();
        if (!pullStart && next !== level) {
          level = next;
          update();
        }
      });
      skyObserver.observe(root, {attributes: true, attributeFilter: ['data-light']});
    }
    update();
    panel.hidden = pull.hidden = false;
    document.addEventListener('DOMContentLoaded', () => {
      window.addEventListener('resize', mountPull);
      mountPull();
    }, {once: true});
  }, {once: true});
})();
