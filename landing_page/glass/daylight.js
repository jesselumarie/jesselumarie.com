(() => {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const ephemeris = node ? require('./sky/suncalc.js') : window.SunCalc;
  const { sillRay } = node ? require('./camera.js') : window.GlassCamera;
  // Photographed viewpoint, checked against the city's address point and
  // rounded to the nearest thousandth of a degree for the public window.
  const latitude = 39.978, longitude = -105.253;
  const clock = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', hour: 'numeric', minute: '2-digit' });

  function smoothWeight(value) {
    const x = Math.min(1, Math.max(0, value));
    return x * x * (3 - 2 * x);
  }

  const radians = Math.PI / 180;
  // Representative 55° east-dipping slab. Its upward surface normal has east
  // and vertical components sin(dip) and cos(dip).
  const faceEast = Math.sin(55 * radians), faceUp = Math.cos(55 * radians);

  function boulderLight(date, position, moon) {
    const sun = position || ephemeris.getPosition(+date, latitude, longitude);
    const elevation = sun.geometricElevation ?? sun.geometricAltitude;
    const up = Math.sin(elevation * radians);
    const east = Math.cos(elevation * radians) * Math.sin(sun.azimuth * radians);
    const sunHeight = Math.max(0, up);
    const night = smoothWeight(-elevation / 10);
    // Scattered sunlight keeps fading between civil and astronomical twilight.
    const deepNight = smoothWeight((-elevation - 6) / 12);
    let moonlight = 0;
    let sill;
    if (deepNight > 0) {
      const lunar = moon ?? ephemeris.getMoonPosition(+date, latitude, longitude);
      const altitude = lunar.geometricElevation ?? lunar.geometricAltitude;
      const fraction = moon?.illuminatedFraction ?? ephemeris.getMoonIllumination(+date).fraction;
      moonlight = Math.max(0, Math.sin(altitude * radians)) * fraction ** 3;
      sill = sillRay(lunar.azimuth, lunar.elevation ?? lunar.altitude, lunar.radius);
      sill.strength *= .22 * moonlight * deepNight;
    } else {
      sill = sillRay(sun.azimuth, sun.elevation ?? sun.altitude ?? elevation, sun.radius);
    }
    const incidence = Math.max(0, faceEast * east + faceUp * up);
    const half = sun.azimuth < 180 ? 'am' : 'pm';
    let light = half === 'am' ? 'dawn' : 'dusk';
    if (elevation < -6) light = 'night';
    if (elevation > 6) light = 'day';
    return {
      light, half,
      twilight: smoothWeight(1 - elevation / 12),
      night, sunHeight, deepNight, moonlight, sill,
      faceSun: incidence * smoothWeight((elevation + 0.8) / 6),
      westGlow: smoothWeight(-east) * (1 - sunHeight) * (1 - night),
      lowSun: smoothWeight(1 - elevation / 34) * (1 - night),
    };
  }

  function apply(root, sun) {
    root.dataset.light = sun.light;
    root.dataset.half = sun.half;
    root.style.setProperty('--twilight', sun.twilight.toFixed(4));
    root.style.setProperty('--night', sun.night.toFixed(4));
    root.style.setProperty('--deep-night', sun.deepNight.toFixed(4));
    root.style.setProperty('--moonlight', sun.moonlight.toFixed(4));
    root.style.setProperty('--sun-height', sun.sunHeight.toFixed(4));
    root.style.setProperty('--face-sun', sun.faceSun.toFixed(4));
    root.style.setProperty('--west-glow', sun.westGlow.toFixed(4));
    root.style.setProperty('--low-sun', sun.lowSun.toFixed(4));
    root.style.setProperty('--sill-beam', sun.sill.strength.toFixed(4));
    root.style.setProperty('--sill-shadow-x', sun.sill.x.toFixed(4));
    root.style.setProperty('--sill-shadow-y', sun.sill.y.toFixed(4));
  }

  const api = { latitude, longitude, clock, boulderLight, apply, smoothWeight };
  if (node) {
    module.exports = api;
  } else {
    window.GlassDaylight = api;
    // Set the sky and marker ink before the window is painted.
    const root = document.documentElement;
    const now = Date.now();
    // Open previews in the right light even before the notepad loads.
    const query = new URLSearchParams(location.search);
    const year = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', year: 'numeric' }).format(now);
    api.holidays = new Map([
      ['witch', { time: Date.UTC(year, 9, 31, 17), weather: '2' }],
      // 10:30 PM in Boulder on the full Moon of Halloween 2020.
      ['reflection', { time: Date.UTC(2020, 10, 1, 4, 30), weather: '0' }],
      ['santa', { time: Date.UTC(year, 11, 24, 23, 32), weather: '2' }],
    ]);
    api.previewTime = api.holidays.get(query.get('holiday'))?.time;
    if (!api.previewTime && query.has('night')) api.previewTime = +ephemeris.getTimes(now, latitude, longitude).nadir;
    const sun = boulderLight(api.previewTime ?? now);
    apply(root, sun);
    root.dataset.ink = sun.night > .33 ? 'cream' : 'navy';
  }
})();
