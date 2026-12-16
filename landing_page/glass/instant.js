(() => {
  const byId = id => document.getElementById(id);
  const camera = byId('sill-camera'), dialog = byId('instant');
  const print = byId('instant-print'), save = byId('instant-save');
  const send = byId('instant-send'), retake = byId('instant-retake');
  const status = byId('instant-status'), close = byId('instant-close');
  const shutter = byId('instant-shutter'), film = print.closest('.instant-film');
  const front = byId('instant-front'), back = byId('instant-back'), flip = byId('instant-flip');
  const message = byId('instant-message'), count = byId('instant-count');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  // Keep Mini film on phones in either orientation and on portrait tablets.
  const mobile = matchMedia('(max-width: 760px), (max-width: 1000px) and (max-height: 500px), ' +
    '(max-width: 1024px) and (orientation: portrait)');
  let shot, picture, motor;

  function chooseCamera() {
    const model = mobile.matches ? 'Instax Mini 12' : 'Instax Square SQ1';
    camera.toggleAttribute('data-square', !mobile.matches);
    camera.setAttribute('aria-label', 'Take a photo of the window with the Fujifilm ' + model);
    camera.title = model + ' · Photograph the window';
  }
  chooseCamera();
  mobile.addEventListener('change', chooseCamera);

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

  function turn(over) {
    film.toggleAttribute('data-back', over);
    front.inert = over;
    back.inert = !over;
    flip.textContent = over ? 'Front' : 'Flip';
    flip.setAttribute('aria-label', over ? 'Show photo' : 'Write on back');
    if (over) {
      count.textContent = message.value.length + ' / ' + message.maxLength;
      if (!send.disabled) status.textContent = 'Only you can see this until you send it.';
      if (!message.readOnly && matchMedia('(pointer: fine)').matches) message.focus({preventScroll: true});
      else flip.focus({preventScroll: true});
    } else if (dialog.dataset.step === 'ready') {
      if (!send.disabled) status.textContent = message.value.trim() ? 'Your note is on the back.' : 'Flip the print to write a note.';
      front.focus({preventScroll: true});
    }
  }

  function aim() {
    const rect = camera.getBoundingClientRect();
    // Keep the same camera and film through a resize until the next exposure.
    const square = camera.hasAttribute('data-square');
    dialog.toggleAttribute('data-square', square);
    dialog.toggleAttribute('data-retake', dialog.open);
    camera.removeAttribute('data-return');
    clear();
    if (message.readOnly) message.value = '';
    message.readOnly = send.disabled = retake.disabled = false;
    send.textContent = 'Send to Jesse';
    if (!still.matches) {
      const rear = new Image();
      rear.src = square ? '/glass/instax-sq1-back.webp' : '/glass/instax-mini-12-back.webp';
    }
    dialog.dataset.step = 'aim';
    turn(false);
    if (!dialog.open) dialog.showModal();
    shutter.focus({preventScroll: true});
    const housing = dialog.querySelector('.instant-camera');
    dialog.style.setProperty('--pickup-x', rect.left + rect.width / 2 - innerWidth / 2 + 'px');
    dialog.style.setProperty('--pickup-y', rect.top + (rect.height - parseFloat(getComputedStyle(camera).paddingBottom)) / 2 - innerHeight / 2 + 'px');
    dialog.style.setProperty('--pickup-scale', rect.width / (housing.offsetWidth || 1));
  }

  async function take() {
    if (dialog.dataset.step !== 'aim' || !dialog.open) return;
    const id = shot = {};
    const square = dialog.hasAttribute('data-square');
    const housing = dialog.querySelector('.instant-camera');
    try {
      dialog.dataset.step = 'shutter';
      sound(false);
      const [photo] = await Promise.all([window.GlassExposure(square), pause(230)]);
      if (shot !== id) return;
      picture = new File([photo], 'flatirons.jpg', {type: 'image/jpeg'});
      save.href = URL.createObjectURL(picture);
      print.src = save.href;
      await print.decode();
      if (shot !== id) return;
      dialog.dataset.step = 'eject';
      // Register the short edge of either orientation to the slot in the rear render.
      const review = film.parentElement;
      const [center, lip, opening] = square ? [.43622, .02283, .5052] : [.3953, .01062, .55];
      const slotX = housing.offsetLeft + (center - .5) * housing.offsetWidth;
      const slotY = housing.offsetTop + lip * housing.offsetHeight;
      const w = film.offsetWidth, h = film.offsetHeight;
      const scale = opening * housing.offsetWidth / Math.min(w, h);
      review.style.setProperty('--slot-stop', review.offsetTop + review.offsetHeight - slotY + 'px');
      film.toggleAttribute('data-wide', w > h);
      film.style.setProperty('--slot-scale', scale);
      film.style.setProperty('--half-sheet', Math.max(w, h) * scale / 2 + 'px');
      film.style.setProperty('--slot-x', slotX - film.offsetLeft - w / 2 + 'px');
      film.style.setProperty('--slot-y', slotY - film.offsetTop - h / 2 + 'px');
      await pause(300);
      if (shot !== id) return;
      sound(true);
      await pause(1580);
      if (shot !== id) return;
      dialog.dataset.step = 'ready';
      turn(false);
    } catch {
      if (shot !== id) return;
      dialog.dataset.step = 'failed';
      status.textContent = 'The picture didn’t develop. Try another shot.';
    }
  }

  camera.addEventListener('click', aim);
  retake.addEventListener('click', aim);
  shutter.addEventListener('click', take);
  dialog.addEventListener('click', event => {
    const outside = event.target === dialog || event.target === film.parentElement;
    if (outside && dialog.dataset.step === 'aim') take();
    else if (dialog.dataset.step === 'ready' && (outside || flip.contains(event.target) || front.contains(event.target))) {
      turn(!film.hasAttribute('data-back'));
    }
  });
  message.addEventListener('input', () => {
    count.textContent = message.value.length + ' / ' + message.maxLength;
    status.textContent = message.value.trim() ? 'Your note will travel with the photo.' : 'Only you can see this until you send it.';
  });

  // Keep note text out of URLs and headers. Bare prints use the original JPEG route.
  async function withNote(photo, text) {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(photo);
    });
    return JSON.stringify({message: text, photo: data.split(',')[1]});
  }

  send.addEventListener('click', async () => {
    if (!picture || send.disabled || dialog.dataset.step !== 'ready') return;
    const id = shot;
    message.readOnly = send.disabled = retake.disabled = true;
    status.textContent = 'Sending your print…';
    try {
      const text = message.value.trim();
      const body = text ? await withNote(picture, text) : picture;
      if (id !== shot) return;
      const response = await fetch('https://6sfainini4u3ewpdhoyehqvsay0dcuan.lambda-url.us-east-1.on.aws/print', {
        method: 'POST', body, credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: text ? {'Content-Type': 'application/json'} : {},
        signal: AbortSignal.timeout(16000)
      });
      if (id !== shot) return;
      if (response.status === 204) {
        send.textContent = 'Sent';
        status.textContent = text ? 'Your print and note were sent to Jesse.' : 'Your print was sent to Jesse.';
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
      if (id === shot) {
        retake.disabled = false;
        message.readOnly = send.disabled;
      }
    }
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    clear();
    message.value = '';
    camera.setAttribute('data-return', '');
    camera.focus({preventScroll: true});
  });
})();
