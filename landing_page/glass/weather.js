(() => {
  'use strict';

  const latitude = 40.015;
  const longitude = -105.2705;
  const zone = 'America/Denver';
  const clock = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' });
  const localCalendar = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  });
  const minute = 60000;

  function localParts(instant) {
    const parts = {};
    for (const { type, value } of localCalendar.formatToParts(instant)) {
      if (type !== 'literal') parts[type] = Number(value);
    }
    return parts;
  }

  function previewDay(visit) {
    const { year, month, day } = localParts(visit);
    // 07:00 UTC is midnight or 1 AM in Boulder, before either clock change.
    function midnight(date) {
      const probe = Date.UTC(year, month - 1, date, 7);
      return probe - localParts(probe).hour * 60 * minute;
    }
    const start = midnight(day);
    return { start, length: (midnight(day + 1) - start) / minute };
  }

  function minuteOnDay(day, instant) {
    const wall = localParts(instant);
    const first = wall.hour * 60 + wall.minute;
    if (day.length === 1440) return first;
    const candidate = localParts(day.start + first * minute);
    // Keep the first occurrence of a repeated time. A nonexistent spring time
    // moves to the corresponding minute after the jump.
    if (candidate.hour === wall.hour) return first;
    const adjusted = first + day.length - 1440;
    const other = localParts(day.start + adjusted * minute);
    return other.hour === wall.hour ? adjusted : first;
  }

  function smoothWeight(value) {
    const x = Math.min(1, Math.max(0, value));
    return x * x * (3 - 2 * x);
  }

  const astronomy = typeof module !== 'undefined' && module.exports ? require('./celestial.js') : window.GlassSky;

  const radians = Math.PI / 180;
  // Representative 55° east-dipping slab. Its upward surface normal has east
  // and vertical components sin(dip) and cos(dip).
  const faceEast = Math.sin(55 * radians), faceUp = Math.cos(55 * radians);

  function boulderLight(date, position = astronomy.sunPosition(+date)) {
    const elevation = position.geometricElevation;
    const up = Math.sin(elevation * radians);
    const east = Math.cos(elevation * radians) * Math.sin(position.azimuth * radians);
    const sunHeight = Math.max(0, up);
    const night = smoothWeight(-elevation / 10);
    const incidence = Math.max(0, faceEast * east + faceUp * up);
    const half = position.azimuth < 180 ? 'am' : 'pm';
    let light = half === 'am' ? 'dawn' : 'dusk';
    if (elevation < -6) light = 'night';
    if (elevation > 6) light = 'day';
    return {
      light, half,
      twilight: smoothWeight(1 - elevation / 12),
      night, sunHeight,
      faceSun: incidence * smoothWeight((elevation + 0.8) / 6),
      westGlow: smoothWeight(-east) * (1 - sunHeight) * (1 - night),
      lowSun: smoothWeight(1 - elevation / 34) * (1 - night),
    };
  }

  // The cloud layers traverse one field at their CSS durations in an 8 mph breeze.
  function cloudRate(mph) {
    return Math.max(3, Number.isFinite(mph) ? mph : 0) / 8;
  }

  // WMO interpretation codes returned for current.weather_code.
  const conditions = [
    [[0], 'clear', 'Clear'],
    [[1], 'clear', 'Mostly clear'],
    [[2], 'cloudy', 'Partly cloudy'],
    [[3], 'cloudy', 'Overcast'],
    [[45, 48], 'fog', 'Fog'],
    [[51, 53, 55], 'rain', 'Drizzle'],
    [[56, 57], 'rain', 'Freezing drizzle'],
    [[61, 63, 65, 80, 81, 82], 'rain', 'Rain'],
    [[66, 67], 'rain', 'Freezing rain'],
    [[71, 73, 75, 77, 85, 86], 'snow', 'Snow'],
    [[95, 96, 99], 'storm', 'Thunderstorms'],
  ];

  const cloudLevels = ['low', 'mid', 'high'];
  // Used by weather previews and older model readings without a cloud level.
  // Values are independent fractions of the sky, so they do not need to sum to one.
  const cloudDefaults = {
    0: [0, 0, 0], 1: [.08, .04, .18], 2: [.44, .26, .26], 3: [.98, .66, .28],
    fog: [.96, .08, .06], rain: [.94, .80, .47], snow: [.92, .83, .46],
    storm: [1, .90, .68], unknown: [.15, .12, .28],
  };

  function cloudCover(code, effect, current) {
    const preset = cloudDefaults[code] || cloudDefaults[effect] || cloudDefaults.unknown;
    if (code === 0 || !current) return preset;
    return cloudLevels.map((level, i) => {
      const percent = current['cloud_cover_' + level];
      return Number.isFinite(percent) && percent >= 0 && percent <= 100 ? percent / 100 : preset[i];
    });
  }

  function weatherReading(current, now) {
    if (!current || !Number.isFinite(current.time) || !Number.isFinite(current.temperature_2m)) return null;
    const age = now - current.time * 1000;
    if (age < -5 * minute || age >= 60 * minute) return null;
    const condition = conditions.find(([codes]) => codes.includes(current.weather_code));
    if (!condition) return null;
    const [, effect, label] = condition;
    return { effect, code: current.weather_code, clouds: cloudCover(current.weather_code, effect, current),
      report: `${Math.round(current.temperature_2m)}°F · ${label}` };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { boulderLight, previewDay, weatherReading, clock, cloudRate };
    return;
  }

  const endpoint = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}`
    + '&current=temperature_2m,weather_code,wind_speed_10m,cloud_cover_low,cloud_cover_mid,cloud_cover_high'
    + '&temperature_unit=fahrenheit&wind_speed_unit=mph&timeformat=unixtime';
  const cacheKey = 'jl-glass-boulder-weather';
  let current;
  try { current = JSON.parse(localStorage.getItem(cacheKey)); } catch {}
  const completeCache = Number.isFinite(current?.wind_speed_10m)
    && cloudLevels.every(level => Number.isFinite(current['cloud_cover_' + level]));
  let lastAttempt = completeCache && weatherReading(current, Date.now()) ? current.time * 1000 : 0;

  const root = document.documentElement;
  const menu = document.getElementById('sky-debug');
  const weatherSelect = document.getElementById('preview-weather');
  const slider = document.getElementById('preview-time');
  const dateInput = document.getElementById('preview-date');
  const windReading = document.getElementById('boulder-wind');
  const scene = document.querySelector('.scenery');
  const canvas = document.querySelector('.celestial-sky');
  const ridge = document.querySelector('.ridge-photo');
  const context = canvas.getContext('2d');
  const sliderClock = document.getElementById('preview-clock');
  const playButton = document.getElementById('play-day');
  const localTime = document.getElementById('local-time');
  const weatherReport = document.getElementById('weather-report');
  const symbol = document.getElementById('weather-symbol');
  const moonMark = document.getElementById('moon-phase');
  const weatherIcons = { cloudy: 'cloud', rain: 'rain', fog: 'fog', snow: 'snow', storm: 'storm' };
  // The upper sky behind the writing darkens before the western horizon.
  const paleInkThreshold = { storm: .11, rain: .22, cloudy: .23 };

  const previews = new Map();
  for (const [[code], effect, label] of conditions) {
    weatherSelect.add(new Option(label, code));
    previews.set(String(code), { code, effect, clouds: cloudCover(code, effect), report: 'Preview · ' + label });
  }
  const layerGroup = document.createElement('optgroup');
  layerGroup.label = 'Cloud layers';
  for (const [value, label, clouds] of [
    ['low', 'Low cumulus', [.68, 0, 0]],
    ['mid', 'Middle cloud patches', [0, .84, 0]],
    ['high', 'High cirrus', [0, 0, .86]],
  ]) {
    layerGroup.append(new Option(label, value));
    previews.set(value, { code: 2, effect: 'cloudy', clouds, report: 'Preview · ' + label });
  }
  weatherSelect.append(layerGroup);
  let previewMinute = null;
  let day = previewDay(Date.now());
  let playing = false;
  let frame;
  let project;
  let driftRate;

  function resizeSky() {
    const pane = canvas.getBoundingClientRect();
    const photo = ridge.getBoundingClientRect();
    if (!pane.width || !context) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(pane.width * dpr);
    canvas.height = Math.round(pane.height * dpr);
    context.setTransform(canvas.width / pane.width, 0, 0, canvas.height / pane.height, 0, 0);
    project = window.GlassCamera.ridgeProjector({
      left: photo.left - pane.left, top: photo.top - pane.top, width: photo.width, height: photo.height,
    });
  }

  function applyWind() {
    // Change speed without jumping the cloud bank to a new point in its pass.
    for (const animation of scene.getAnimations({ subtree: true })) {
      if (animation.animationName === 'sky-drift') animation.updatePlaybackRate(driftRate);
    }
  }

  function updateWind(mph) {
    const rate = cloudRate(mph);
    if (driftRate !== rate) {
      driftRate = rate;
      applyWind();
    }
    const text = Number.isFinite(mph) ? Math.round(mph) + ' mph' : 'Unavailable';
    if (windReading.textContent !== text) windReading.textContent = text;
  }
  scene.addEventListener('animationstart', applyWind);

  // The weather note is a marker drawing of the same lit face as the Moon outside.
  function inkMoon({ illuminatedFraction, lightDirection }) {
    const width = 18 * (1 - 2 * illuminatedFraction);
    const back = Math.abs(width) < .01 ? 'L24 6' : `A${Math.abs(width).toFixed(2)} 18 0 0 ${width < 0 ? 1 : 0} 24 6`;
    moonMark.setAttribute('d', illuminatedFraction < .01 ? '' : `M24 6C34 5.5 42 13 42 24S34 42 24 42${back}Z`);
    const angle = Math.atan2(-lightDirection.up, lightDirection.right) * 180 / Math.PI;
    moonMark.setAttribute('transform', `rotate(${angle.toFixed(1)} 24 24)`);
  }

  function paint() {
    const now = Date.now();
    const simulatingTime = previewMinute !== null;
    const selected = previews.get(weatherSelect.value);
    if (!simulatingTime && (now < day.start || now >= day.start + day.length * minute)) day = previewDay(now);
    const instant = simulatingTime ? day.start + previewMinute * minute : now;
    const positions = astronomy.positions(instant);
    const sun = boulderLight(instant, positions.sun);

    root.dataset.light = sun.light;
    root.dataset.half = sun.half;
    root.style.setProperty('--twilight', sun.twilight.toFixed(4));
    root.style.setProperty('--night', sun.night.toFixed(4));
    root.style.setProperty('--sun-height', sun.sunHeight.toFixed(4));
    root.style.setProperty('--face-sun', sun.faceSun.toFixed(4));
    root.style.setProperty('--west-glow', sun.westGlow.toFixed(4));
    root.style.setProperty('--low-sun', sun.lowSun.toFixed(4));
    root.dataset.preview = String(simulatingTime || Boolean(selected));

    let reading = weatherReading(current, now);
    updateWind(reading ? current.wind_speed_10m : null);
    if (selected) reading = selected;
    const clouds = reading?.clouds || cloudDefaults.unknown;
    const [low, mid, high] = clouds;
    const cloudSun = (1 - .82 * low) * (1 - .60 * mid) * (1 - .30 * high);
    cloudLevels.forEach((level, i) => root.style.setProperty('--' + level + '-cloud', clouds[i]));
    root.style.setProperty('--cloud-sun', cloudSun.toFixed(4));
    root.dataset.lowCloud = low >= .78 || reading?.code >= 45 ? 'deck' : 'cumulus';
    root.dataset.weather = reading?.effect || 'unknown';
    root.dataset.ink = sun.night > (paleInkThreshold[reading?.effect] ?? .33) ? 'cream' : 'navy';
    if (reading) root.dataset.weatherCode = String(reading.code);
    else delete root.dataset.weatherCode;
    if (project) astronomy.draw(canvas, instant, project, sun.night, reading?.code, positions, cloudSun);
    let report = reading?.report || 'Weather unavailable';
    if (simulatingTime && !selected) report = 'Time preview · ' + report;
    if (weatherReport.textContent !== report) weatherReport.textContent = report;
    const icon = weatherIcons[reading?.effect] || (sun.light === 'night' ? 'moon' : 'sun');
    if (icon === 'moon') inkMoon(positions.moon);
    symbol.setAttribute('href', '#' + icon);

    slider.max = String(day.length - 1);
    if (simulatingTime) {
      slider.value = String(previewMinute);
    } else {
      const { year, month, day: date } = localParts(now);
      const today = [year, String(month).padStart(2, '0'), String(date).padStart(2, '0')].join('-');
      if (dateInput.value !== today) dateInput.value = today;
      slider.value = String(Math.floor((now - day.start) / minute));
    }
    const time = clock.format(instant);
    localTime.textContent = time;
    sliderClock.value = time;
    slider.setAttribute('aria-valuetext', time);
  }

  function animateDay() {
    cancelAnimationFrame(frame);
    if (!playing || document.hidden) return;
    const start = performance.now();
    const from = previewMinute;
    function tick(stamp) {
      const elapsedMinutes = Math.floor(Math.max(0, stamp - start) * day.length / minute);
      const next = (from + elapsedMinutes) % day.length;
      if (next !== previewMinute) {
        previewMinute = next;
        paint();
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  function setPlaying(active) {
    playing = active;
    playButton.textContent = playing ? 'Pause day' : 'Play day';
    playButton.setAttribute('aria-pressed', String(playing));
    animateDay();
  }

  slider.addEventListener('input', () => {
    setPlaying(false);
    previewMinute = slider.valueAsNumber;
    paint();
  });
  dateInput.addEventListener('change', () => {
    if (!Number.isFinite(dateInput.valueAsNumber)) {
      previewMinute = null;
    } else {
      // UTC noon and Boulder noon always share a calendar date.
      const previous = day.start + slider.valueAsNumber * minute;
      day = previewDay(dateInput.valueAsNumber + 12 * 60 * minute);
      previewMinute = minuteOnDay(day, previous);
    }
    setPlaying(false);
    paint();
  });
  weatherSelect.addEventListener('change', paint);
  playButton.addEventListener('click', () => {
    previewMinute = slider.valueAsNumber;
    setPlaying(!playing);
    paint();
  });
  document.getElementById('reset-live').addEventListener('click', () => {
    setPlaying(false);
    previewMinute = null;
    weatherSelect.value = 'live';
    update();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  });
  document.addEventListener('click', event => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  });

  async function update() {
    if (document.hidden) return;
    paint();
    const now = Date.now();
    if (now - lastAttempt < 15 * minute) return;
    lastAttempt = now;
    try {
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) return;
      const data = await response.json();
      if (!weatherReading(data.current, Date.now())) return;
      current = data.current;
      paint();
      try { localStorage.setItem(cacheKey, JSON.stringify(current)); } catch {}
    } catch {
      // The clock and light continue offline; paint expires the last reading.
    }
  }

  resizeSky();
  new ResizeObserver(() => {
    resizeSky();
    if (!document.hidden) paint();
  }).observe(canvas);

  menu.inert = false;
  if (new URLSearchParams(location.search).has('debug')) menu.open = true;
  update();
  setInterval(update, minute);
  document.addEventListener('visibilitychange', () => {
    animateDay();
    update();
  });
})();
