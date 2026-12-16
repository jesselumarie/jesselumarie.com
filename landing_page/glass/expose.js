// The sky, reflected room, handwriting and guest marks are local layers.
// A wider negative can also pick up the shelf underneath the window.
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

  async function backdrop(square) {
    const mirror = getComputedStyle(glass, '::before');
    const room = new Image(), frame = new Image();
    frame.src = '/glass/window-recess.jpg';
    const sill = square ? new Image() : null;
    if (sill) sill.src = '/glass/instax-sill.webp';
    room.src = mirror.backgroundImage.match(/url\("(.+?)"\)/)?.[1] || '/glass/room-reflection.webp';
    const ridge = scene.querySelector('.ridge-photo');
    const snow = document.documentElement.dataset.ridgeSnow === 'covered';
    const slope = snow ? new Image() : ridge;
    if (snow) slope.src = '/glass/edinboro-snow.webp';
    const banks = scene.classList.contains('lit-clouds') ? [] : [...GlassBackdrop.cloudLayers()].map(([, img]) => img);
    const layers = [room, frame, slope, ...banks];
    if (sill) layers.push(sill);
    await Promise.all([document.fonts.ready, ...layers.map(img => img.decode().catch(() => {}))]);
    return {room, slope, frame, sill};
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
    const flight = scene.querySelector('.witch, .sleigh');
    if (flight) {
      const rect = flight.getBoundingClientRect();
      ctx.save();
      ctx.globalAlpha = Number(flight.style.opacity);
      ctx.drawImage(flight, (rect.x - box.x) * sx, (rect.y - box.y) * sy, rect.width * sx, rect.height * sy);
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
      // The room can be an embedded first exposure or a moonlit WebP.
      const tall = room.naturalHeight > room.naturalWidth;
      const rw = tall ? Math.max(w, h * .49) : w;
      const rh = tall ? h * 1.01 : Math.max(h * 1.01, w * .44);
      const mirror = getComputedStyle(glass, '::before');
      const [dx, dy] = mirror.translate.split(' ').map(parseFloat);
      const zoom = Number(mirror.scale) || 1;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Number(mirror.opacity);
      ctx.translate(w * .5 * (1 - zoom) + (dx || 0) * sx, h * .5 * (1 - zoom) + (dy || 0) * sy);
      ctx.scale(zoom, zoom);
      ctx.drawImage(room, (w - rw) * .47, -h * .01, rw, rh);
      ctx.restore();
    }
    gradient(ctx, [[0, 'rgba(238,242,244,' + (.15 * (1 - night)) + ')'], [.4, 'transparent'], [.91, 'transparent'], [1, '#09182536']]);
  }

  window.GlassExposure = async square => {
    const images = await backdrop(square);
    const box = pane.getBoundingClientRect();
    const scale = Math.min(3, 1640 / Math.max(box.width, box.height));
    const view = sheet(scale * box.width, scale * box.height);
    const {width: w, height: h} = view.canvas;
    expose(view, box, images);
    view.scale(w / box.width, h / box.height);
    await window.GlassPhotoInk(view);

    // Both films are 86 mm tall. Only a Mini held sideways needs turning.
    const mm = 24, wide = !square && w > h;
    const paper = square ? 72 : 54, image = square ? 62 : 46;
    const rail = (paper - image) / 2;
    const print = sheet((wide ? 86 : paper) * mm, (wide ? paper : 86) * mm);
    print.fillStyle = '#faf9f2';
    print.fillRect(0, 0, print.canvas.width, print.canvas.height);
    const aw = (wide ? 62 : image) * mm, ah = (wide ? image : 62) * mm;
    print.save();
    print.translate((wide ? 6 : rail) * mm, (wide ? rail : 6) * mm);
    print.beginPath();
    print.roundRect(0, 0, aw, ah, 5);
    print.clip();

    // Let the jamb enter the shot on tall and panoramic screens. Register
    // to the same photographed gasket as frame.css, keeping all the ink.
    const scaleToFilm = square ? Math.min(.946 * aw / w, .73 * ah / h) : Math.min(aw / w, ah / h) * .978;
    const pw = w * scaleToFilm, ph = h * scaleToFilm;
    const x = (aw - pw) / 2;
    const y = square ? Math.min((ah - ph) / 2, ah - ph * 1.26) : (ah - ph) / 2;
    if (images.frame.naturalWidth) {
      const sx = pw / 1153, sy = ph / 651;
      const left = x - 190 * sx, top = y - 159 * sy;
      const fw = 1536 * sx, fh = 1024 * sy;
      // Continue the plaster beyond the photographed recess on wide monitors.
      print.fillStyle = '#ccc9c0';
      print.fillRect(0, 0, aw, ah);
      if (top > 0) print.drawImage(images.frame, 0, 0, 1536, 16, left, 0, fw, top + 1);
      if (top + fh < ah) print.drawImage(images.frame, 0, 1016, 1536, 8, left, top + fh - 1, fw, ah - top - fh + 1);
      print.drawImage(images.frame, left, top, fw, fh);
      if (images.sill?.naturalWidth) {
        // The shelf cutouts have a shared contact line 11.2% down their width.
        const width = Math.min(pw, ph * 1.8);
        print.drawImage(images.sill, (aw - width) / 2, y + ph + 132 * sy - width * .112, width, width / 8);
      }
      const css = getComputedStyle(scene);
      const night = Number(css.getPropertyValue('--night'));
      print.fillStyle = 'rgba(255, 154, 53,' + (.18 * Number(css.getPropertyValue('--west-glow'))) + ')';
      print.fillRect(0, 0, aw, ah);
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
    print.translate((rail + .8) * mm, 78.6 * mm);
    print.rotate(-.032);
    print.font = 5.4 * mm + 'px "Window Hand"';
    print.fillText('The Flatirons', 0, 0, 44 * mm);
    print.rotate(.032);
    print.textAlign = 'right';
    print.fillStyle = '#685e51';
    print.font = 1.65 * mm + 'px monospace';
    const stamp = new Intl.DateTimeFormat('en-US', {timeZone:'America/Denver', year:'numeric', month:'short', day:'numeric'});
    print.fillText(stamp.format(new Date()).toUpperCase(), (image - 1.5) * mm, 4.2 * mm);

    const jpeg = await new Promise(resolve => print.canvas.toBlob(resolve, 'image/jpeg', .92));
    if (!jpeg) throw Error('Print failed');
    // Canvas encoders leave the physical size unspecified. Set both JFIF
    // densities in pixels per cm so Save and Send preserve the paper size.
    const header = new DataView(await jpeg.slice(0, 18).arrayBuffer());
    if (header.getUint16(2) !== 0xffe0 || header.getUint32(6) !== 0x4a464946) return jpeg;
    header.setUint8(13, 2);
    header.setUint16(14, mm * 10);
    header.setUint16(16, mm * 10);
    return new Blob([header, jpeg.slice(18)], {type: jpeg.type});
  };
})();
