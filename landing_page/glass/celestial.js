(() => {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const ephemeris = node ? require('./sky/suncalc.js') : window.SunCalc;
  const catalog = node ? require('./sky/stars.js') : window.GlassStars;
  const { latitude, longitude, smoothWeight } = node ? require('./daylight.js') : window.GlassDaylight;
  const { exposedDisc } = node ? require('./camera.js') : window.GlassCamera;
  const rad = Math.PI / 180;
  const day = 86400000;
  const epoch = Date.UTC(2000, 0, 1, 12);
  const au = 149597870.7;
  const sinLat = Math.sin(latitude * rad);
  const cosLat = Math.cos(latitude * rad);

  function apparentBody(position, radius) {
    // Scale the ephemeris's standard-atmosphere bend to ~833 hPa at 1625 m.
    const geometricElevation = position.geometricAltitude;
    const elevation = geometricElevation + 0.82 * (position.altitude - geometricElevation);
    return { azimuth: position.azimuth, geometricElevation, elevation, radius };
  }

  function sunPosition(instant) {
    const anomaly = (357.5291 + 0.98560028 * ((instant - epoch) / day)) * rad;
    const distance = au * (1.00014 - 0.01671 * Math.cos(anomaly) - 0.00014 * Math.cos(2 * anomaly));
    const sun = apparentBody(ephemeris.getPosition(instant, latitude, longitude), Math.asin(695700 / distance));
    sun.distance = distance;
    return sun;
  }

  function positions(instant, sun = sunPosition(instant)) {
    const observation = ephemeris.getMoonPosition(instant, latitude, longitude);
    const h = observation.geometricAltitude * rad;
    const earthRadius = 6378;
    // Triangle from Earth's centre to the observer and Moon. The catalogued
    // geocentric distance alone makes the disc too small near culmination.
    const distance = Math.sqrt(observation.distance ** 2 - (earthRadius * Math.cos(h)) ** 2)
      - earthRadius * Math.sin(h);
    const moon = apparentBody(observation, Math.asin(1737.4 / distance));
    const s = sun.geometricElevation * rad;
    const az = (sun.azimuth - moon.azimuth) * rad;
    const elongationCos = Math.sin(h) * Math.sin(s) + Math.cos(h) * Math.cos(s) * Math.cos(az);
    const sunMoonDistance = Math.sqrt(sun.distance ** 2 + distance ** 2 - 2 * sun.distance * distance * elongationCos);
    moon.illuminatedFraction = (1 + (distance - sun.distance * elongationCos) / sunMoonDistance) / 2;
    moon.lightDirection = tangentDirection(moon, sun);
    return { sun, moon };
  }

  function localSidereal(instant) {
    const days = (instant - epoch) / day;
    const t = days / 36525;
    return ((280.46061837 + 360.98564736629 * days + 0.000387933 * t * t
      - t ** 3 / 38710000 + longitude) % 360) * rad;
  }

  let catalogDay;
  let meanStars;
  function starsOfDate(instant) {
    const utcDay = Math.floor(instant / day);
    if (utcDay === catalogDay) return meanStars;
    catalogDay = utcDay;
    const t = (instant - epoch) / (day * 36525);
    // Meeus ch. 21: J2000 to the mean equator and equinox of date.
    const zeta = (2306.2181 + 0.30188 * t + 0.017998 * t * t) * t * rad / 3600;
    const z = (2306.2181 + 1.09468 * t + 0.018203 * t * t) * t * rad / 3600;
    const theta = (2004.3109 - 0.42665 * t - 0.041833 * t * t) * t * rad / 3600;
    const cz = Math.cos(z), sz = Math.sin(z), ct = Math.cos(theta), st = Math.sin(theta);
    const motion = (t * 100) / 3600000; // mas/year to degrees over the interval
    meanStars = catalog.map(([ra, dec, mag, bv, pmRA, pmDec]) => {
      const a = (ra + motion * pmRA / Math.cos(dec * rad)) * rad + zeta;
      const d = (dec + motion * pmDec) * rad;
      const cd = Math.cos(d), sd = Math.sin(d);
      const x = ct * cd * Math.cos(a) - st * sd;
      const y = cd * Math.sin(a);
      const color = bv < 0.1 ? '#c8d6ff' : bv < 0.65 ? '#e6e8ff' : bv < 1.1 ? '#fff1d9' : '#ffdbba';
      return { x: cz * x - sz * y, y: sz * x + cz * y, z: st * cd * Math.cos(a) + ct * sd, mag, color };
    });
    return meanStars;
  }

  function circle(ctx, x, y, radius) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fill();
  }

  function drawStars(ctx, instant, project, sky, transmission, night) {
    const twilight = Math.max(0, Math.min(1, (-sky.sun.geometricElevation - 2) / 13)) * night;
    if (twilight < 0.01 || transmission < 0.1) return;
    const moonlight = Math.max(0, Math.sin(sky.moon.elevation * rad)) * sky.moon.illuminatedFraction;
    const limit = 5.6 - (1 - twilight) * 6 - moonlight * 1.4;
    const sidereal = localSidereal(instant);
    const c = Math.cos(sidereal), s = Math.sin(sidereal);
    for (const star of starsOfDate(instant)) {
      if (star.mag > limit) break; // sorted by apparent magnitude
      const meridian = star.x * c + star.y * s;
      const up = star.z * sinLat + meridian * cosLat;
      if (up <= 0) continue;
      const elevation = Math.asin(up) / rad;
      // Kasten–Young optical air mass and a clear, high-altitude V-band extinction.
      const airMass = 1 / (up + 0.50572 * (elevation + 6.07995) ** -1.6364);
      const magnitude = star.mag + 0.16 * airMass;
      if (magnitude > limit) continue;
      const east = star.y * c - star.x * s;
      const north = star.z * cosLat - meridian * sinLat;
      const azimuth = (Math.atan2(east, north) / rad + 360) % 360;
      const refraction = 0.82 * 1.02 / (60 * Math.tan((elevation + 10.3 / (elevation + 5.11)) * rad));
      const point = project(azimuth, elevation + refraction);
      if (!point) continue;
      // Pogson flux on a compressed display response. Bright stars spread a
      // little further across photographic pixels instead of becoming flat dots.
      const flux = 10 ** (-0.4 * magnitude);
      const signal = Math.log1p(140 * flux) / Math.log(141);
      ctx.fillStyle = star.color;
      ctx.globalAlpha = Math.min(0.98, signal) * twilight * transmission;
      circle(ctx, point.x, point.y, 0.55 + 0.81 * Math.sqrt(signal));
      if (signal > .32) {
        ctx.globalAlpha *= .09;
        circle(ctx, point.x, point.y, 1.8 + 1.7 * signal);
        ctx.globalAlpha *= .25;
        circle(ctx, point.x, point.y, 3.8 + 3.2 * signal);
      }
    }
  }

  function drawSun(ctx, point, sun, transmission, skylineY) {
    const { x, y, scale } = point;
    const radius = scale * sun.radius;
    // Outside the photographed field, the nearest edge estimates how much
    // scattered light reaches the pane. The emitter stays at its true bearing.
    const skyline = skylineY?.(x, true) ?? y + scale * Math.tan(sun.elevation * rad);
    const clearance = skyline - y;
    // The photograph clips the actual disc. Its exposed area controls the bloom
    // on the sky and the glare on the glass as the limb slips behind the rock.
    const exposed = exposedDisc(point, radius, skylineY ?? (() => skyline));
    // The photographic clouds in front of this canvas occlude the emitter
    // locally. A gap in a broken cloud bank can still reveal the bright core.
    const direct = smoothWeight((transmission - .12) / .55);
    const low = smoothWeight((34 - sun.elevation) / 30);
    const twilight = smoothWeight((sun.geometricElevation + 7) / 7);
    const afterglow = smoothWeight(1 + clearance / (scale * .19));
    const air = Math.sqrt(transmission) * twilight * afterglow;
    const spread = scale * (.42 + .46 * low);

    ctx.save();
    ctx.translate(x, y);
    // Scattered light lingers above the ridge after the direct beam is gone.
    // At low elevations it spreads farther along the horizon than up the sky.
    ctx.save();
    ctx.scale(1, 1 - .42 * low);
    ctx.globalAlpha = air * (.52 + .48 * low);
    const haze = ctx.createRadialGradient(0, 0, 0, 0, 0, spread);
    haze.addColorStop(0, 'rgba(255,248,218,1)');
    haze.addColorStop(.13, `rgba(255,${Math.round(247 - 35 * low)},${Math.round(235 - 114 * low)},.92)`);
    haze.addColorStop(.41, `rgba(255,${Math.round(237 - 83 * low)},${Math.round(227 - 157 * low)},.58)`);
    haze.addColorStop(.72, `rgba(255,${Math.round(236 - 107 * low)},${Math.round(233 - 138 * low)},.18)`);
    haze.addColorStop(1, 'rgba(255,154,117,0)');
    ctx.fillStyle = haze;
    circle(ctx, 0, 0, spread);
    ctx.restore();

    ctx.globalAlpha = direct * exposed;
    const bloom = ctx.createRadialGradient(0, 0, radius, 0, 0, radius * 22);
    bloom.addColorStop(0, 'rgba(255,255,251,1)');
    bloom.addColorStop(.055, 'rgba(255,254,220,.95)');
    bloom.addColorStop(.25, 'rgba(255,228,142,.65)');
    bloom.addColorStop(.55, 'rgba(255,186,91,.24)');
    bloom.addColorStop(1, 'rgba(255,157,79,0)');
    ctx.fillStyle = bloom;
    circle(ctx, 0, 0, radius * 22);

    ctx.globalAlpha = direct;
    const disc = ctx.createRadialGradient(0, 0, radius * .75, 0, 0, radius);
    disc.addColorStop(0, '#fffef0');
    disc.addColorStop(.84, '#fff6d5');
    disc.addColorStop(1, 'rgba(255,237,193,.76)');
    ctx.fillStyle = disc;
    circle(ctx, 0, 0, radius);
    ctx.restore();

    return { x, y, spread: radius * 44, strength: exposed * direct };
  }

  // Direction of a distant light or pole in the Moon's local sky.
  function tangentDirection(body, target) {
    const h = body.geometricElevation * rad, s = target.geometricElevation * rad;
    const delta = (target.azimuth - body.azimuth) * rad;
    return {
      right: Math.cos(s) * Math.sin(delta),
      up: Math.sin(s) * Math.cos(h) - Math.cos(s) * Math.sin(h) * Math.cos(delta),
    };
  }

  // Project a neighboring ray through the same lens to include camera roll.
  function directionOnDisc(body, { right, up }, project, center) {
    const h = body.geometricElevation * rad;
    const ray = project(body.azimuth + 0.01 * right / Math.max(0.01, Math.cos(h)), body.elevation + 0.01 * up);
    return ray ? Math.atan2(ray.y - center.y, ray.x - center.x) : Math.atan2(-up, right);
  }

  // NASA Scientific Visualization Studio, CGI Moon Kit, LROC WAC mosaic.
  // Orthographic near-side crop of https://svs.gsfc.nasa.gov/4720/ .
  let albedo;
  if (!node) {
    albedo = new Image();
    albedo.src = new URL('sky/moon.jpg', document.currentScript.src).href;
  }
  function drawMoon(ctx, point, radius, project, sky, instant, transmission, night) {
    const { moon } = sky;
    const fraction = moon.illuminatedFraction;
    const limb = directionOnDisc(moon, moon.lightDirection, project, point);
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(limb);
    // A faint forward-scattered halo peaks on the illuminated side.
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 12);
    halo.addColorStop(0, 'rgba(224,239,255,.46)');
    halo.addColorStop(.12, 'rgba(160,199,255,.22)');
    halo.addColorStop(.36, 'rgba(111,166,244,.075)');
    halo.addColorStop(1, 'rgba(109,164,247,0)');
    ctx.globalAlpha = transmission * night * Math.sqrt(fraction);
    ctx.fillStyle = halo;
    ctx.save();
    ctx.translate(radius * (1 - fraction), 0);
    circle(ctx, 0, 0, radius * 12);
    ctx.restore();
    ctx.globalAlpha = transmission * night * 0.05 * (1 - fraction);
    ctx.fillStyle = '#bbc9d6';
    circle(ctx, 0, 0, radius);
    // The illuminated limb is circular and the terminator is an ellipse
    // with signed width (1 − 2f). Their enclosed area is exactly fπr².
    ctx.beginPath();
    ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
    const terminator = 1 - 2 * fraction;
    if (Math.abs(terminator) < 0.0001) ctx.lineTo(0, -radius);
    else ctx.ellipse(0, 0, Math.abs(terminator) * radius, radius, 0,
      Math.PI / 2, -Math.PI / 2, terminator > 0);
    ctx.closePath();
    ctx.clip();
    ctx.globalAlpha = transmission * (0.55 + 0.45 * night);
    if (albedo?.naturalWidth) {
      // Mean lunar pole (IAU J2000), projected into the local vertical plane.
      const hourAngle = localSidereal(instant) - 269.995 * rad;
      const declination = 66.539 * rad;
      const cd = Math.cos(declination), sd = Math.sin(declination);
      const pole = {
        azimuth: Math.atan2(-cd * Math.sin(hourAngle), sd * cosLat - cd * Math.cos(hourAngle) * sinLat) / rad,
        geometricElevation: Math.asin(sd * sinLat + cd * Math.cos(hourAngle) * cosLat) / rad,
      };
      const north = directionOnDisc(moon, tangentDirection(moon, pole), project, point);
      ctx.rotate(north + Math.PI / 2 - limb);
      ctx.drawImage(albedo, -radius, -radius, 2 * radius, 2 * radius);
    } else {
      ctx.fillStyle = '#e7e4db';
      ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
    }
    ctx.restore();
  }

  function draw(canvas, instant, projectRay, night, weatherCode, sky = positions(instant), cloudSun) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    ctx.save();
    const transform = ctx.getTransform();
    const width = canvas.width / transform.a, height = canvas.height / transform.d;
    function project(azimuth, elevation, margin = 0.025) {
      const p = projectRay(azimuth, elevation);
      if (!p) return null;
      const pad = 4 + margin * p.scale; // allow a partial disc and its halo at the frame edge
      return p.x < -pad || p.y < -pad || p.x > width + pad || p.y > height + pad ? null : p;
    }
    const code = Number(weatherCode);
    const defaultTransmission = !Number.isFinite(code) || code < 1 ? 1 : code === 1 ? 0.95 : code === 2 ? 0.82 : 0.07;
    const transmission = code >= 1 && code <= 3 && Number.isFinite(cloudSun) ? cloudSun : defaultTransmission;
    drawStars(ctx, instant, project, sky, transmission, night);
    let glare;
    if (sky.sun.geometricElevation > -7) {
      // Let light from just outside the pane reach the glass at its true bearing.
      const point = project(sky.sun.azimuth, sky.sun.elevation, .88);
      if (point) glare = drawSun(ctx, point, sky.sun, transmission, projectRay.skylineY);
    }
    // Enlarge the visible disc around its measured center, including at the window edge.
    const moonRadius = 2 * sky.moon.radius;
    if (sky.moon.elevation > -moonRadius / rad) {
      const point = project(sky.moon.azimuth, sky.moon.elevation, moonRadius);
      if (point) drawMoon(ctx, point, point.scale * moonRadius, project, sky, instant, transmission, night);
    }
    ctx.restore();
    if (albedo && !albedo.complete) albedo.onload = () => draw(canvas, instant, projectRay, night, weatherCode, sky, cloudSun);
    return glare;
  }

  const api = { draw, sunPosition, positions, localSidereal };
  if (node) module.exports = api;
  else window.GlassSky = api;
})();
