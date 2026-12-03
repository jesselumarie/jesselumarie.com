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

  function ridgeProjector(rect) {
    const sx = rect.width / 900;
    const sy = rect.height / 165;
    return function project(azimuth, elevation) {
      const bearing = azimuth * rad - heading;
      const altitude = elevation * rad;
      const level = Math.cos(altitude);
      const right = level * Math.sin(bearing);
      const forward = level * Math.cos(bearing);
      const up = Math.sin(altitude);
      const depth = forward * cosPitch + up * sinPitch;
      if (depth <= 0) return null;
      const vertical = up * cosPitch - forward * sinPitch;
      const magnification = focal / depth;
      return {
        x: rect.left + sx * (450 + magnification * (right * cosRoll + vertical * sinRoll)),
        y: rect.top + sy * (337.5 - 256 - magnification * (vertical * cosRoll - right * sinRoll)),
        scale: Math.sqrt(sx * sy) * magnification,
      };
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { ridgeProjector };
  else window.GlassCamera = { ridgeProjector };
})();
