// Expose the pane only. The moving sky, reflected room, hand and guest marks
// are all local layers. The viewfinder and sill are outside the photograph.
(() => {
  const pane = document.querySelector('.pane');
  const scene = pane.querySelector('.scenery');
  const glass = pane.querySelector('.glass-surface');

  function sheet(width, height) {
    const el = document.createElement('canvas');
    el.width = Math.round(width);
    el.height = Math.round(height);
    return el.getContext('2d');
  }

  function gradient(ctx, stops) {
    const fill = ctx.createLinearGradient(0, 0, 0, ctx.canvas.height);
    for (const [at, color] of stops) fill.addColorStop(at, color);
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  async function backdrop() {
    const mirror = getComputedStyle(glass, '::before');
    const room = new Image();
    room.src = mirror.backgroundImage.match(/url\("(.+?)"\)/)?.[1] || '/glass/room-reflection.webp';
    const ridge = scene.querySelector('.ridge-photo');
    const snow = document.documentElement.dataset.ridgeSnow === 'covered';
    const slope = snow ? new Image() : ridge;
    if (snow) slope.src = '/glass/edinboro-snow.webp';
    const banks = scene.classList.contains('lit-clouds') ? [] : [...GlassBackdrop.cloudLayers()].map(([, img]) => img);
    await Promise.all([document.fonts.ready, ...[room, slope, ...banks].map(img => img.decode().catch(() => {}))]);
    return {room, slope};
  }

  function expose(ctx, box, {room, slope}) {
    const {width: w, height: h} = ctx.canvas;
    const sx = w / box.width, sy = h / box.height;
    const css = getComputedStyle(scene);
    function layer(selector) {
      const el = scene.querySelector(selector), style = getComputedStyle(el);
      if (!el.width || !el.height || style.display === 'none' || style.visibility === 'hidden') return;
      ctx.save();
      ctx.globalAlpha = Number(style.opacity);
      if (style.mixBlendMode === 'screen') ctx.globalCompositeOperation = 'screen';
      ctx.drawImage(el, 0, 0, w, h);
      ctx.restore();
    }
    GlassBackdrop.paintSky(ctx, css);
    layer('.celestial-sky');
    if (!scene.classList.contains('lit-clouds') && getComputedStyle(scene.querySelector('.scenery-clouds')).display !== 'none') {
      const clouds = sheet(w, h);
      GlassBackdrop.paintClouds(clouds, sx, sy);
      clouds.filter = 'none';
      clouds.globalAlpha = 1;
      clouds.globalCompositeOperation = 'destination-in';
      gradient(clouds, [[.64, 'black'], [.84, 'transparent']]);
      ctx.drawImage(clouds.canvas, 0, 0);
    }
    layer('.storm-lightning');
    window.GlassLandscape?.render();
    if (scene.classList.contains('landscape-ready')) layer('.landscape');
    else {
      const ridge = scene.querySelector('.scenery-ridge');
      const rect = ridge.getBoundingClientRect();
      if (!slope.naturalWidth) throw Error('The ridge is still loading');
      ctx.save();
      ctx.filter = getComputedStyle(ridge).filter + ' ' + getComputedStyle(ridge.firstElementChild).filter.replace('none', '');
      ctx.drawImage(slope, (rect.x - box.x) * sx, (rect.y - box.y) * sy, rect.width * sx, rect.height * sy);
      ctx.restore();
    }
    const night = Number(css.getPropertyValue('--night'));
    ctx.save();
    ctx.globalAlpha = Number(getComputedStyle(scene, '::after').opacity);
    gradient(ctx, [[0, 'transparent'], [.78, night > .5 ? '#58616e' : '#d0dae1'], [1, night > .5 ? '#3d4a54' : '#aebec8']]);
    ctx.restore();
    layer('.pane-rain');
    layer('.falling-snow');

    if (room.naturalWidth) {
      const tall = room.src.includes('portrait');
      const rw = tall ? Math.max(w, h * .49) : w;
      const rh = tall ? h * 1.01 : Math.max(h * 1.01, w * .44);
      const reflection = sheet(w, h);
      reflection.drawImage(room, (w - rw) * .47, -h * .01, rw, rh);
      reflection.globalCompositeOperation = 'destination-in';
      const feather = reflection.createLinearGradient(.14 * w, 0, .26 * w, 0);
      feather.addColorStop(0, 'transparent');
      feather.addColorStop(1, 'black');
      reflection.fillStyle = feather;
      reflection.fillRect(0, 0, w, h);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Number(getComputedStyle(glass, '::before').opacity);
      ctx.drawImage(reflection.canvas, 0, 0);
      ctx.restore();
    }
    gradient(ctx, [[0, 'rgba(238,242,244,' + (.15 * (1 - night)) + ')'], [.4, 'transparent'], [.91, 'transparent'], [1, '#09182536']]);
  }

  window.GlassExposure = async () => {
    const images = await backdrop();
    const box = pane.getBoundingClientRect();
    const scale = Math.min(3, 1640 / Math.max(box.width, box.height));
    const view = sheet(scale * box.width, scale * box.height);
    const {width: w, height: h} = view.canvas;
    expose(view, box, images);
    view.scale(w / box.width, h / box.height);
    await window.GlassPhotoInk(view);

    // The white rails and handwritten caption travel with the JPEG.
    const edge = Math.round(Math.min(w, h) * .047);
    const print = sheet(w + 2 * edge, h + 5 * edge);
    print.fillStyle = '#f8f6ed';
    print.fillRect(0, 0, print.canvas.width, print.canvas.height);
    print.drawImage(view.canvas, edge, edge);
    print.strokeStyle = '#372c2455';
    print.lineWidth = 1.8;
    print.strokeRect(edge, edge, w, h);
    print.fillStyle = '#192e54';
    print.translate(edge * 1.3, h + edge * 3.55);
    print.rotate(-.027);
    print.font = edge * 1.26 + 'px "Window Hand"';
    print.fillText('The Flatirons', 0, 0, w * .54);
    print.rotate(.027);
    print.textAlign = 'right';
    print.fillStyle = '#685e51';
    print.font = edge * .68 + 'px monospace';
    const stamp = new Intl.DateTimeFormat('en-US', {timeZone:'America/Denver', year:'numeric', month:'short', day:'numeric'});
    print.fillText(stamp.format(new Date()).toUpperCase(), w - edge * .6, -edge * .13);
    return new Promise((resolve, reject) => print.canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Print failed')), 'image/jpeg', .92));
  };
})();
