(() => {
  'use strict';

  // Pinhole fit to IMG_6094's skyline against Mapzen Terrain Tiles, seeded
  // by the photo's 24 mm equivalent lens and 269° true compass heading.
  // Reference photo: 900 × 675; the ridge asset spans source rows 256–421.
  const rad = Math.PI / 180;
  const heading = 265.73 * rad;
  const pitch = 7.666 * rad;
  const roll = -.712 * rad;
  const focal = 632.83;
  const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
  const sinRoll = Math.sin(roll), cosRoll = Math.cos(roll);

  // First 50%-opaque row of each column in the 2000 × 367 Edinboro ridge.
  // Linear segments reproduce that trace within two original pixels.
  const skyline = [
    [0, 71], [4, 73], [7, 60], [9, 57], [11, 48], [17, 53], [19, 44], [24, 45], [28, 37], [30, 37],
    [36, 43], [37, 48], [39, 50], [42, 39], [44, 40], [48, 34], [54, 36], [57, 41], [63, 64],
    [69, 67], [77, 61], [97, 61], [101, 57], [118, 57], [125, 53], [171, 52], [187, 57], [252, 57],
    [282, 65], [374, 50], [445, 84], [463, 88], [530, 126], [536, 122], [546, 124], [557, 119],
    [562, 112], [591, 113], [617, 128], [637, 134], [643, 141], [648, 142], [665, 160], [675, 164],
    [692, 179], [719, 178], [756, 185], [774, 183], [811, 190], [826, 182], [836, 171], [845, 173],
    [872, 154], [891, 150], [913, 140], [931, 129], [935, 122], [941, 118], [955, 117], [967, 110],
    [986, 105], [994, 105], [1005, 111], [1038, 110], [1044, 115], [1057, 112], [1092, 116],
    [1115, 122], [1151, 119], [1164, 112], [1200, 109], [1212, 103], [1234, 103], [1238, 100],
    [1251, 99], [1262, 105], [1271, 106], [1280, 100], [1287, 99], [1333, 116], [1350, 120],
    [1366, 119], [1389, 129], [1407, 125], [1418, 130], [1453, 132], [1489, 143], [1503, 141],
    [1561, 161], [1588, 176], [1601, 173], [1606, 164], [1635, 163], [1641, 150], [1651, 151],
    [1662, 157], [1677, 159], [1733, 192], [1752, 198], [1790, 220], [1824, 224], [1836, 229],
    [1856, 223], [1891, 218], [1908, 219], [1918, 215], [1999, 215],
  ];

  function ridgeProjector(rect) {
    const sx = rect.width / 900;
    const sy = rect.height / 165;
    // Camera-space unit vector, with +y down the image. Unlike a projected
    // point this is defined for all bearings, including the morning sky.
    function direction(azimuth, elevation) {
      const bearing = azimuth * rad - heading;
      const altitude = elevation * rad;
      const level = Math.cos(altitude);
      const right = level * Math.sin(bearing);
      const forward = level * Math.cos(bearing);
      const up = Math.sin(altitude);
      const depth = forward * cosPitch + up * sinPitch;
      const vertical = up * cosPitch - forward * sinPitch;
      return [right * cosRoll + vertical * sinRoll, right * sinRoll - vertical * cosRoll, depth];
    }
    const cx = rect.left + sx * 450, cy = rect.top + sy * (337.5 - 256);
    function project(azimuth, elevation) {
      const [x, y, depth] = direction(azimuth, elevation);
      if (depth <= 0) return null;
      const magnification = focal / depth;
      return {
        x: cx + sx * magnification * x,
        y: cy + sy * magnification * y,
        scale: Math.sqrt(sx * sy) * magnification,
      };
    }
    project.direction = direction;
    project.lens = [cx, cy, Math.sqrt(sx * sy) * focal];

    // Offscreen peaks can block glare, so the lookup spans the full photograph.
    project.skylineY = function (x, extendEdge = false) {
      if (!extendEdge && (x < rect.left || x > rect.left + rect.width)) return null;
      const column = Math.max(0, Math.min(1999, (x - rect.left) * 2000 / rect.width - .5));
      let i = 1;
      while (skyline[i][0] < column) i++;
      const [x0, y0] = skyline[i - 1];
      const [x1, y1] = skyline[i];
      const row = y0 + (y1 - y0) * (column - x0) / (x1 - x0);
      return rect.top + row * rect.height / 367;
    };
    return project;
  }

  // The share of a circular source above the local slope of the photographed skyline.
  function exposedDisc({ x, y }, radius, skylineY) {
    const clearance = skylineY(x, true) - y;
    const rise = (skylineY(x + radius, true) - skylineY(x - radius, true)) / 2;
    const limb = Math.max(-1, Math.min(1, clearance / Math.hypot(radius, rise)));
    return (Math.acos(-limb) + limb * Math.sqrt(1 - limb * limb)) / Math.PI;
  }

  const fullRidge = ridgeProjector({ left: 0, top: 0, width: 2000, height: 367 });
  function sillRay(azimuth, elevation, radius = .00465) {
    const bearing = azimuth * rad - heading;
    const forward = Math.cos(bearing);
    if (elevation <= 0 || forward <= 0) return { x: 0, y: 0, strength: 0 };
    const point = fullRidge(azimuth, elevation);
    const visible = exposedDisc(point, point.scale * radius, fullRidge.skylineY);
    // Shadow displacement per unit of object height on the horizontal sill.
    const reach = Math.min(4.5, 1 / Math.tan(elevation * rad));
    return { x: -Math.sin(bearing) * reach, y: forward * reach,
      strength: visible * Math.min(1, 2 * forward * Math.cos(elevation * rad)) };
  }

  const api = { ridgeProjector, exposedDisc, sillRay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.GlassCamera = api;
})();
