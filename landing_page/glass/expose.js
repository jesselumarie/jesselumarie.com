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
    const room = new Image(), frame = new Image();
    frame.src = '/glass/window-recess.jpg';
    room.src = mirror.backgroundImage.match(/url\("(.+?)"\)/)?.[1] || '/glass/room-reflection.webp';
    const ridge = scene.querySelector('.ridge-photo');
    const snow = document.documentElement.dataset.ridgeSnow === 'covered';
    const slope = snow ? new Image() : ridge;
    if (snow) slope.src = '/glass/edinboro-snow.webp';
    const banks = scene.classList.contains('lit-clouds') ? [] : [...GlassBackdrop.cloudLayers()].map(([, img]) => img);
    await Promise.all([document.fonts.ready, ...[room, frame, slope, ...banks].map(img => img.decode().catch(() => {}))]);
    return {room, slope, frame};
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

    // Mini film is 54 × 86 mm with a 46 × 62 mm image and a wide writing margin.
    // The same sheet leaves the slot short edge first for either orientation.
    const mm = 24, wide = w > h;
    const print = sheet((wide ? 86 : 54) * mm, (wide ? 54 : 86) * mm);
    print.fillStyle = '#faf9f2';
    print.fillRect(0, 0, print.canvas.width, print.canvas.height);
    const aw = (wide ? 62 : 46) * mm, ah = (wide ? 46 : 62) * mm;
    print.save();
    print.translate((wide ? 6 : 4) * mm, (wide ? 4 : 6) * mm);
    print.beginPath();
    print.roundRect(0, 0, aw, ah, 5);
    print.clip();

    // Let the jamb enter the shot on tall and panoramic screens. Register
    // to the same photographed gasket as frame.css, keeping all the ink.
    const scaleToFilm = Math.min(aw / w, ah / h) * .978;
    const pw = w * scaleToFilm, ph = h * scaleToFilm;
    const x = (aw - pw) / 2, y = (ah - ph) / 2;
    if (images.frame.naturalWidth) {
      const sx = pw / 1153, sy = ph / 651;
      print.fillStyle = '#ccc9c0';
      print.fillRect(0, 0, aw, ah);
      print.drawImage(images.frame, x - 190 * sx, y - 159 * sy, 1536 * sx, 1024 * sy);
      const night = Number(getComputedStyle(scene).getPropertyValue('--night'));
      print.fillStyle = 'rgba(26, 35, 53,' + (.12 + .54 * night) + ')';
      print.fillRect(0, 0, aw, ah);
    }
    print.drawImage(view.canvas, x - 1, y - 1, pw + 2, ph + 2);
    print.strokeStyle = '#372c2477';
    print.lineWidth = 3;
    print.stroke();
    print.restore();

    if (wide) {
      print.translate(0, print.canvas.height);
      print.rotate(-Math.PI / 2);
    }
    print.fillStyle = '#192e54';
    print.translate(4.8 * mm, 78.6 * mm);
    print.rotate(-.032);
    print.font = 5.4 * mm + 'px "Window Hand"';
    print.fillText('The Flatirons', 0, 0, 44 * mm);
    print.rotate(.032);
    print.textAlign = 'right';
    print.fillStyle = '#685e51';
    print.font = 1.65 * mm + 'px monospace';
    const stamp = new Intl.DateTimeFormat('en-US', {timeZone:'America/Denver', year:'numeric', month:'short', day:'numeric'});
    print.fillText(stamp.format(new Date()).toUpperCase(), 44.5 * mm, 4.2 * mm);
    return new Promise((resolve, reject) => print.canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Print failed')), 'image/jpeg', .92));
  };
})();
