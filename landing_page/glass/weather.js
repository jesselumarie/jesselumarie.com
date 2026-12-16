(() => {
  'use strict';

  const zone = 'America/Denver';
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

  const astronomy = typeof module !== 'undefined' && module.exports ? require('./celestial.js') : window.GlassSky;
  const daylight = typeof module !== 'undefined' && module.exports ? require('./daylight.js') : window.GlassDaylight;
  const { latitude, longitude, boulderLight, clock } = daylight;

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

  function sunTransmission(code, [low, mid, high]) {
    const transmission = (1 - .82 * low) * (1 - .60 * mid) * (1 - .30 * high);
    // A continuous overcast deck diffuses the beam even when it is all high cloud.
    return code === 3 ? Math.min(.08, transmission) : transmission;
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

  // Find the solar center crossing the *visible* photographic skyline. The Sun
  // can set beyond the pane in winter, or beyond a narrow phone crop in summer.
  function visibleSunset(selected, project, width, height) {
    function clearance(day, minutes) {
      const sun = astronomy.sunPosition(day.start + minutes * minute);
      if (sun.azimuth < 180 || sun.elevation < 0) return null;
      const p = project(sun.azimuth, sun.elevation);
      if (!p || p.x < p.scale * sun.radius || p.x > width - p.scale * sun.radius || p.y < 0 || p.y > height) return null;
      const ridge = project.skylineY(p.x);
      return ridge === null ? null : (ridge - p.y) / (p.scale * sun.radius);
    }
    // Try the chosen day first, then nearby weeks until the crossing fits.
    for (let weeks = 0; weeks <= 16; weeks++) {
      for (const offset of weeks ? [weeks * 7, -weeks * 7] : [0]) {
        const day = offset ? previewDay(selected.start + (offset * 24 + 12) * 60 * minute) : selected;
        let previous = null;
        for (let m = day.length - 720; m < day.length - 90; m += 4) {
          const current = clearance(day, m);
          if (previous > 0 && current !== null && current <= 0) {
            let lo = m - 4, hi = m;
            while (hi - lo > .02) {
              const mid = (lo + hi) / 2;
              if (clearance(day, mid) > 0) lo = mid;
              else hi = mid;
            }
            const contact = (lo + hi) / 2;
            const start = contact - 8, end = contact + 10;
            if (clearance(day, start) > 1 && clearance(day, end) < -1) return { day, contact, start, end };
          }
          previous = current;
        }
      }
    }
    return null;
  }

  const snowCoverMaxAge = 26 * 60 * minute;

  function ridgeSnow(observation, now) {
    if (observation?.source !== 'boulder-flatiron-cam') return null;
    const age = now - Date.parse(observation.observedAt);
    if (!Number.isFinite(age) || age < -2 * minute || age > snowCoverMaxAge) return null;
    return ['bare', 'patchy', 'covered'].includes(observation.cover) ? observation.cover : null;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { boulderLight, previewDay, visibleSunset, weatherReading, clock, cloudRate, sunTransmission, ridgeSnow };
    return;
  }

  // Neighborhood precision is enough for the gridded weather forecast.
  const endpoint = `https://api.open-meteo.com/v1/forecast?latitude=${latitude.toFixed(2)}&longitude=${longitude.toFixed(2)}`
    + '&current=temperature_2m,weather_code,wind_speed_10m,cloud_cover_low,cloud_cover_mid,cloud_cover_high'
    + '&temperature_unit=fahrenheit&wind_speed_unit=mph&timeformat=unixtime';
  const cacheKey = 'jl-glass-south-boulder-weather';
  const ridgeCacheKey = 'jl-glass-flatirons-snow-v1';
  let snowObservation;
  let lastRidgeAttempt = -Infinity;
  try { snowObservation = JSON.parse(localStorage.getItem(ridgeCacheKey)); } catch {}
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
  const windSlider = document.getElementById('preview-wind');
  const liveWind = document.getElementById('live-wind');
  const windReading = document.getElementById('boulder-wind');
  const scene = document.querySelector('.scenery');
  const glass = document.querySelector('.glass-surface');
  // The room is a virtual image behind the glass. Let the viewer lean
  // slightly without shifting the near ink, droplet paths or peak labels.
  const canLean = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  const pane = glass.parentElement;
  pane.addEventListener('pointermove', event => {
    if (!canLean.matches || event.pointerType !== 'mouse' || event.buttons || pane.dataset.tool) return;
    const rect = pane.getBoundingClientRect();
    glass.style.setProperty('--lean-x', (event.clientX - rect.left - .5 * rect.width) * .024 + 'px');
    glass.style.setProperty('--lean-y', (event.clientY - rect.top - .5 * rect.height) * .016 + 'px');
  });
  pane.addEventListener('pointerleave', () => {
    glass.style.removeProperty('--lean-x');
    glass.style.removeProperty('--lean-y');
  });
  const canvas = document.querySelector('.celestial-sky');
  const ridge = document.querySelector('.ridge-photo');
  const peakNotes = document.querySelectorAll('.peak-note');
  const context = canvas.getContext('2d');
  const sliderClock = document.getElementById('preview-clock');
  const playButton = document.getElementById('play-day');
  const sunsetButton = document.getElementById('watch-sunset');
  const shortDate = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'short', day: 'numeric' });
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
  let day = previewDay(daylight.previewTime ?? Date.now());
  let previewMinute = daylight.previewTime == null ? null : Math.floor((daylight.previewTime - day.start) / minute);
  let playing = false;
  let sunsetPreview;
  let frame;
  let project;
  let driftRate;
  let refreshTimer;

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
    window.GlassLandscape?.resize(pane, photo, project.lens);

    // Project the photo landmarks first, so the labels follow the real crop.
    const photoX = column => photo.left - pane.left + photo.width * column / 2000;
    const greenY = project.skylineY(photoX(1252));
    for (const note of peakNotes) {
      note.hidden = false;
      const flatirons = note.classList.contains('flatirons');
      const summitX = photoX(Number(note.dataset.column));
      // In portrait, the Third Flatiron may leave the pane. A second slab at the
      // geographic bearing of the group stays visible in the center crop.
      const inset = flatirons && (summitX > pane.width - 12 || (pane.width < 500 && pane.height > pane.width));
      const targetX = inset ? photoX(1293) : summitX;
      const offscreen = targetX < 0 || targetX > pane.width;
      const x = offscreen ? Math.max(8, Math.min(pane.width - 8, targetX)) : targetX;
      note.toggleAttribute('data-inset', inset);
      note.toggleAttribute('data-offscreen', offscreen);
      const preferLeft = note.classList.contains('green-mountain') || (pane.height < 290 && !flatirons);
      const left = x + note.offsetWidth > pane.width - 6 || (preferLeft && x > note.offsetWidth + 6);
      note.toggleAttribute('data-label-left', left);
      let y = project.skylineY(x) - 4;
      if (flatirons) y = photo.top - pane.top + photo.height * (inset ? 136 : 161) / 367;
      if (offscreen) y = Math.min(project.skylineY(x) - 34, greenY - 62);
      note.style.left = x + 'px';
      note.style.top = y + 'px';

      const arrow = note.querySelector('svg');
      // A short sideways arrow at the jamb and a tall leader between close
      // ridgelines each need a nib-sized tip at their own aspect ratio.
      const viewBox = offscreen ? '0 0 32 12' : inset ? '0 0 22 90' : '0 0 38 40';
      if (arrow.getAttribute('viewBox') !== viewBox) {
        arrow.setAttribute('viewBox', viewBox);
        const path = arrow.firstElementChild;
        path.dataset.original ||= path.getAttribute('d');
        path.setAttribute('d', offscreen ? 'M31 1C20 0 8 6 0 12m4-6-4 6 8-1' :
          inset ? 'M21 2C5 9 -2 55 0 90m-4-8 4 8 5-7' : path.dataset.original);
      }
    }
  }

  function applyWind() {
    // Change speed without jumping the cloud bank to a new point in its pass.
    for (const animation of scene.getAnimations({ subtree: true })) {
      if (animation.animationName === 'sky-drift') animation.updatePlaybackRate(driftRate);
    }
  }

  function updateWind(observed) {
    const liveMph = Number.isFinite(observed) && observed >= 0 ? observed : null;
    const mph = liveWind.checked ? liveMph : windSlider.valueAsNumber;
    windSlider.max = String(Math.max(60, Math.round(liveMph ?? 0), Math.round(mph ?? 0)));
    if (liveWind.checked) windSlider.value = String(Math.round(mph ?? 0));
    root.style.setProperty('--wind-mph', mph ?? 0);
    const rate = cloudRate(mph);
    if (driftRate !== rate) {
      driftRate = rate;
      applyWind();
    }
    const text = mph === null ? 'Unavailable' : Math.round(mph) + ' mph';
    if (windReading.value !== text) windReading.value = text;
    windSlider.setAttribute('aria-valuetext', text);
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
    const sun = boulderLight(instant, positions.sun, positions.moon);

    daylight.apply(root, sun);
    root.dataset.preview = String(simulatingTime || Boolean(selected) || !liveWind.checked);

    let reading = weatherReading(current, now);
    updateWind(reading ? current.wind_speed_10m : null);
    if (selected) reading = selected;
    const clouds = reading?.clouds || cloudDefaults.unknown;
    const cloudSun = sunTransmission(reading?.code, clouds);
    cloudLevels.forEach((level, i) => root.style.setProperty('--' + level + '-cloud', clouds[i]));
    root.style.setProperty('--cloud-sun', cloudSun.toFixed(4));
    root.dataset.lowCloud = clouds[0] >= .78 || reading?.code >= 45 ? 'deck' : 'cumulus';
    root.dataset.weather = reading?.effect || 'unknown';
    // A preview changes the sky. Age the observed ground cover against the real clock.
    root.dataset.ridgeSnow = ridgeSnow(snowObservation, now) ?? 'unknown';
    root.dataset.ink = sun.night > (paleInkThreshold[reading?.effect] ?? .33) ? 'cream' : 'navy';
    if (reading) root.dataset.weatherCode = String(reading.code);
    else delete root.dataset.weatherCode;
    if (project) {
      // A distant cloud can still receive direct light after the local ridge
      // shades the window. Fade the cloud light into twilight at its true bearing.
      const source = project(positions.sun.azimuth, positions.sun.elevation);
      const beam = source && !(reading?.code >= 3)
        ? daylight.smoothWeight((positions.sun.geometricElevation + 7) / 8) * daylight.smoothWeight((cloudSun - .07) / .65)
        : 0;
      scene.style.setProperty('--cloud-beam', beam.toFixed(4));
      if (beam) {
        scene.style.setProperty('--cloud-sun-x', source.x.toFixed(2) + 'px');
        scene.style.setProperty('--cloud-sun-y', source.y.toFixed(2) + 'px');
      }
      const glare = astronomy.draw(canvas, instant, project, sun.night, reading?.code, positions, cloudSun);
      window.GlassLandscape?.light(sun, project.direction(positions.sun.azimuth, positions.sun.elevation),
        beam, clouds, cloudSun, reading?.code, glare?.strength ?? 0);
      glass.style.setProperty('--glare', glare?.strength ?? 0);
      if (glare?.strength) {
        glass.style.setProperty('--glare-center', `${glare.x}px ${glare.y}px`);
        glass.style.setProperty('--glare-radius', `${glare.spread}px`);
      }
    }
    let report = reading?.report || 'Weather unavailable';
    if (sunsetPreview) report = 'Sunset preview · ' + shortDate.format(instant);
    else if (simulatingTime && !selected) report = 'Time preview · ' + report;
    else if (!liveWind.checked && !selected) report = 'Wind preview · ' + report;
    if (weatherReport.textContent !== report) weatherReport.textContent = report;
    const icon = weatherIcons[reading?.effect] || (sun.light === 'night' ? 'moon' : 'sun');
    if (icon === 'moon') inkMoon(positions.moon);
    symbol.setAttribute('href', '#' + icon);

    slider.max = String(day.length - 1);
    const { year, month, day: date } = localParts(instant);
    window.GlassHolidays?.update(month, date, sun, cloudSun, simulatingTime);
    const calendarDate = [year, String(month).padStart(2, '0'), String(date).padStart(2, '0')].join('-');
    if (dateInput.value !== calendarDate) dateInput.value = calendarDate;
    slider.value = String(previewMinute ?? Math.floor((now - day.start) / minute));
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
      const elapsed = Math.max(0, stamp - start);
      // One evening minute per second lets the viewer see both solar limbs
      // cross the rock. The full-day control keeps its original one-minute loop.
      const next = sunsetPreview ? Math.min(sunsetPreview.end, from + Math.floor(elapsed / 100) / 10)
        : (from + Math.floor(elapsed * day.length / minute)) % day.length;
      if (next !== previewMinute) {
        previewMinute = next;
        const previousLight = root.dataset.light;
        paint();
        if (!sunsetPreview && previousLight !== root.dataset.light) window.GlassHolidays?.previewDate();
      }
      if (sunsetPreview && next >= sunsetPreview.end) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  function setPlaying(active) {
    playing = active;
    playButton.textContent = playing && !sunsetPreview ? 'Pause day' : 'Play day';
    playButton.setAttribute('aria-pressed', String(playing && !sunsetPreview));
    sunsetButton.textContent = playing && sunsetPreview ? 'Pause sunset' : 'Watch sunset';
    sunsetButton.setAttribute('aria-pressed', String(Boolean(playing && sunsetPreview)));
    animateDay();
  }

  let calendarEdited = false;
  function previewCalendar() {
    calendarEdited = menu.open;
    paint();
    window.GlassHolidays?.previewDate();
  }
  menu.addEventListener('toggle', () => {
    if (menu.open || !calendarEdited) return;
    calendarEdited = false;
    // On narrow panes most of the crossing was behind the open notepad.
    window.GlassHolidays?.previewDate(scene.clientWidth < 600);
  });
  slider.addEventListener('input', () => {
    sunsetPreview = null;
    setPlaying(false);
    previewMinute = slider.valueAsNumber;
    previewCalendar();
  });
  dateInput.addEventListener('change', () => {
    sunsetPreview = null;
    if (!Number.isFinite(dateInput.valueAsNumber)) {
      previewMinute = null;
    } else {
      // UTC noon and Boulder noon always share a calendar date.
      const previous = day.start + slider.valueAsNumber * minute;
      day = previewDay(dateInput.valueAsNumber + 12 * 60 * minute);
      previewMinute = minuteOnDay(day, previous);
    }
    setPlaying(false);
    previewCalendar();
  });
  weatherSelect.addEventListener('change', paint);
  windSlider.addEventListener('input', () => {
    liveWind.checked = false;
    paint();
  });
  liveWind.addEventListener('change', paint);
  playButton.addEventListener('click', () => {
    const startDay = !playing || Boolean(sunsetPreview);
    sunsetPreview = null;
    previewMinute = slider.valueAsNumber;
    setPlaying(startDay);
    paint();
  });
  function closeNotepad() {
    calendarEdited = false;
    if (!menu.open) return;
    menu.open = false;
    menu.querySelector('summary').focus({ preventScroll: true });
  }
  for (const button of menu.querySelectorAll('[data-holiday]')) {
    button.addEventListener('click', () => {
      const { time, weather } = daylight.holidays.get(button.dataset.holiday);
      sunsetPreview = null;
      setPlaying(false);
      day = previewDay(time);
      previewMinute = minuteOnDay(day, time);
      weatherSelect.value = weather;
      closeNotepad();
      paint();
      window.GlassHolidays.replay();
    });
  }
  function watchSunset(autoplay = true) {
    if (sunsetPreview && playing) { setPlaying(false); return; }
    if (!project) return;
    const match = visibleSunset(day, project, canvas.clientWidth, canvas.clientHeight);
    if (!match) return;
    const resume = sunsetPreview && match.day.start === day.start
      && previewMinute >= match.start && previewMinute < match.end;
    sunsetPreview = match;
    day = match.day;
    if (!resume) previewMinute = match.start;
    if (!resume) weatherSelect.value = '2';
    closeNotepad();
    paint();
    setPlaying(autoplay);
  }
  sunsetButton.addEventListener('click', () => watchSunset());
  document.getElementById('reset-live').addEventListener('click', () => {
    sunsetPreview = null;
    setPlaying(false);
    previewMinute = null;
    liveWind.checked = true;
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

  async function updateRidgeSnow(now) {
    if (now - lastRidgeAttempt < 30 * minute) return;
    lastRidgeAttempt = now;
    try {
      const response = await fetch('/glass/conditions/flatirons.json', { signal: AbortSignal.timeout(8000) });
      if (!response.ok) return;
      const reading = await response.json();
      if (!ridgeSnow(reading, Date.now())) return;
      if (ridgeSnow(snowObservation, now) && Date.parse(reading.observedAt) < Date.parse(snowObservation.observedAt)) return;
      snowObservation = reading;
      paint();
      try { localStorage.setItem(ridgeCacheKey, JSON.stringify(reading)); } catch {}
    } catch {
      // Missing, blocked or expired observations don't interfere with live weather.
    }
  }

  async function update() {
    clearTimeout(refreshTimer);
    if (document.hidden) return;
    paint();
    // In a minute the sun moves roughly half its diameter. Keep its passage
    // across the western ridge continuous without polling the forecast faster.
    const followingSun = previewMinute === null && root.dataset.half === 'pm' && root.dataset.light !== 'night';
    refreshTimer = setTimeout(update, followingSun ? 5000 : minute);
    const now = Date.now();
    void updateRidgeSnow(now);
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
  const skyResize = new ResizeObserver(() => {
    resizeSky();
    if (!document.hidden) paint();
  });
  skyResize.observe(canvas);
  document.fonts?.ready.then(resizeSky);

  menu.inert = false;
  const query = new URLSearchParams(location.search);
  if (query.has('debug')) menu.open = true;
  const holiday = daylight.holidays.get(query.get('holiday'));
  if (holiday) weatherSelect.value = holiday.weather;
  if (previews.has(query.get('weather'))) weatherSelect.value = query.get('weather');
  update();
  if (query.has('sunset')) watchSunset(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  document.addEventListener('visibilitychange', () => {
    animateDay();
    update();
  });
})();
