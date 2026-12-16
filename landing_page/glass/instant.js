(() => {
  const byId = id => document.getElementById(id);
  const camera = byId('sill-camera'), dialog = byId('instant');
  const print = byId('instant-print'), save = byId('instant-save');
  const send = byId('instant-send'), retake = byId('instant-retake');
  const status = byId('instant-status'), close = byId('instant-close');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let shot, picture, motor;

  // Two short shutter contacts, then the easing pitch of the film rollers.
  function sound(rollers) {
    const audio = window.GlassSound?.camera();
    if (!audio) return;
    const duration = rollers ? .89 : .16;
    const rate = audio.sampleRate;
    const buffer = audio.createBuffer(1, rate * duration, rate);
    const samples = buffer.getChannelData(0);
    let phase = 0, grain = 0;
    const click = dt => dt < 0 ? 0 : Math.exp(-dt * 77) * (grain + .21 * Math.sin(dt * 7100));
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate;
      grain = .68 * grain + .32 * (Math.random() * 2 - 1);
      if (rollers) {
        const speed = Math.min(1, t * 16, (duration - t) * 9);
        phase += 2 * Math.PI * (146 + 3 * Math.sin(t * 47)) * speed / rate;
        samples[i] = .034 * speed * (Math.sin(phase) + .27 * Math.sin(phase * 4) + grain * 2) + .27 * click(t - .84);
      } else samples[i] = .49 * click(t) + .33 * click(t - .068);
    }
    motor = audio.createBufferSource();
    motor.buffer = buffer;
    motor.connect(audio.destination);
    motor.start();
  }

  function clear() {
    shot = null;
    motor?.stop();
    picture = null;
    if (save.href) URL.revokeObjectURL(save.href);
    save.removeAttribute('href');
    print.removeAttribute('src');
    status.textContent = '';
  }
  const pause = ms => new Promise(resolve => setTimeout(resolve, still.matches ? 0 : ms));

  async function take() {
    const rect = camera.getBoundingClientRect();
    clear();
    const id = shot = {};
    send.disabled = retake.disabled = false;
    send.textContent = 'Send to Jesse';
    if (!still.matches) {
      const rear = new Image();
      rear.src = '/glass/instax-mini-12-back.webp';
    }
    dialog.dataset.step = 'focus';
    if (!dialog.open) dialog.showModal();
    close.focus({preventScroll: true});
    const housing = dialog.querySelector('.instant-camera');
    dialog.style.setProperty('--pickup-x', rect.left + rect.width / 2 - innerWidth / 2 + 'px');
    dialog.style.setProperty('--pickup-y', rect.top + (rect.height - parseFloat(getComputedStyle(camera).paddingBottom)) / 2 - innerHeight / 2 + 'px');
    dialog.style.setProperty('--pickup-scale', rect.width / (housing.offsetWidth || 1));
    try {
      await pause(1780);
      if (shot !== id) return;
      dialog.dataset.step = 'shutter';
      sound(false);
      const [photo] = await Promise.all([window.GlassExposure(), pause(230)]);
      if (shot !== id) return;
      picture = new File([photo], 'flatirons.jpg', {type: 'image/jpeg'});
      save.href = URL.createObjectURL(picture);
      print.src = save.href;
      await print.decode();
      if (shot !== id) return;
      dialog.dataset.step = 'eject';
      // Register the short edge of either orientation to the slot in the rear render.
      const review = print.parentElement;
      const slotY = housing.offsetTop + .01062 * housing.offsetHeight;
      const w = print.offsetWidth, h = print.offsetHeight;
      const scale = .55 * housing.offsetWidth / Math.min(w, h);
      review.style.setProperty('--slot-stop', review.offsetTop + review.offsetHeight - slotY + 'px');
      print.toggleAttribute('data-wide', w > h);
      print.style.setProperty('--slot-scale', scale);
      print.style.setProperty('--half-sheet', Math.max(w, h) * scale / 2 + 'px');
      print.style.setProperty('--slot-x', housing.offsetLeft - .1047 * housing.offsetWidth - print.offsetLeft - w / 2 + 'px');
      print.style.setProperty('--slot-y', slotY - print.offsetTop - h / 2 + 'px');
      await pause(300);
      if (shot !== id) return;
      sound(true);
      await pause(1580);
      if (shot !== id) return;
      dialog.dataset.step = 'ready';
      status.textContent = 'Only you can see this print until you share it.';
    } catch {
      if (shot !== id) return;
      dialog.dataset.step = 'failed';
      status.textContent = 'The picture didn’t develop. Try another shot.';
    }
  }

  camera.addEventListener('click', take);
  retake.addEventListener('click', take);
  send.addEventListener('click', async () => {
    if (!picture || send.disabled || dialog.dataset.step !== 'ready') return;
    const id = shot;
    send.disabled = retake.disabled = true;
    status.textContent = 'Sending your print…';
    try {
      const response = await fetch('https://6sfainini4u3ewpdhoyehqvsay0dcuan.lambda-url.us-east-1.on.aws/print', {
        method: 'POST', body: picture, credentials: 'omit', referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(16000)
      });
      if (id !== shot) return;
      if (response.status === 204) {
        send.textContent = 'Sent';
        status.textContent = 'Your print was sent to Jesse.';
        return;
      }
      status.textContent = response.status === 429
        ? 'Too many prints. Try again later.'
        : 'Couldn’t send. Save your print or try again.';
      send.disabled = false;
    } catch {
      if (id !== shot) return;
      status.textContent = 'Couldn’t confirm delivery. You can still save your print.';
      send.disabled = false;
    } finally {
      if (id === shot) retake.disabled = false;
    }
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    clear();
    camera.focus({preventScroll: true});
  });
})();
