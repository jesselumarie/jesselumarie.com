// Serve landing_page locally, then run: node scripts/build_glass_preview.cjs http://localhost:8000
// Requires Playwright's Chromium browser and ffmpeg on PATH.
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { mkdtemp, copyFile, writeFile, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const fps = 24;
const sampleRate = 44100;
const overlap = 0.75;
const output = path.resolve(__dirname, '../landing_page/glass');
// The west-facing window on March 23 has both a ridge sunset and a waxing crescent.
const shots = [
  { name: 'writing', code: '2', start: 18 * 60 + 13, end: 18 * 60 + 13, seconds: 16 },
  { name: 'sunset', code: '2', start: 18 * 60 + 13, end: 18 * 60 + 25, seconds: 5 },
  { name: 'moon', code: '0', start: 22 * 60 + 30, end: 23 * 60 + 37, seconds: 4.5 },
  { name: 'rain', code: '61', start: 16 * 60, end: 16 * 60, seconds: 6 },
  { name: 'snow', code: '71', start: 12 * 60, end: 12 * 60, seconds: 4 },
  { name: 'plush', code: '0', start: 17 * 60, end: 17 * 60, seconds: 4 },
  { name: 'book', code: '0', start: 17 * 60, end: 17 * 60, seconds: 6 },
];

async function capture(page, dir, shot) {
  await page.evaluate(async ({ name, code, start, seconds, sampleRate }) => {
    const weather = document.getElementById('preview-weather');
    weather.value = code;
    weather.dispatchEvent(new Event('change'));
    const time = document.getElementById('preview-time');
    time.value = start;
    time.dispatchEvent(new Event('input'));
    if (name === 'writing') {
      // Schedule the actual nib contacts on the frame clock, independently of
      // how long Chromium takes to capture each still.
      const audio = new OfflineAudioContext(1, seconds * sampleRate, sampleRate);
      await window.prepareGlassSounds(audio);
      const began = performance.now();
      window.previewAudio = { audio, live: window.GlassSound };
      window.GlassSound = window.createGlassNib(audio, () => (performance.now() - began) / 1000);
      document.getElementById('replay-writing').click();
      document.activeElement.blur();
    }
  }, { ...shot, sampleRate });
  if (shot.name === 'book') {
    await page.locator('#sill-book').evaluate(cover => cover.click());
    await page.locator('#glass-book[open][data-page="about"]').waitFor({ state: 'attached' });
  }
  const plush = shot.name === 'plush' && await page.locator('#sill-moogle').boundingBox();
  await page.evaluate(() => Promise.all([...document.images].filter(img => img.getClientRects().length).map(img => img.decode())));
  // Let the pane get wet, then catch the storm's first discharge on camera.
  if (shot.name === 'rain') {
    await page.clock.runFor(18000);
    await page.evaluate(() => {
      const weather = document.getElementById('preview-weather');
      weather.value = '95';
      weather.dispatchEvent(new Event('change'));
    });
  }
  for (let i = 0; i < shot.seconds * fps; i++) {
    const t = i / (shot.seconds * fps - 1);
    if (shot.name === 'book' && i === 2 * fps) {
      await page.locator('#book-next').evaluate(link => link.click());
      await page.locator('.book-verso .book-plate img').first().evaluate(img => img.decode());
    }
    if (plush) {
      const x = plush.x + plush.width * .32, y = plush.y + plush.height * .23;
      if (i === 7) {
        await page.mouse.move(x, y);
        await page.mouse.down();
      }
      if (i > 7 && i <= 48) {
        const travel = (i - 7) / 41;
        const arc = travel * travel * (3 - 2 * travel);
        await page.mouse.move(x + 170 * arc, y - 112 * Math.sin(arc * Math.PI * .82));
      }
      if (i === 49) {
        await page.mouse.up();
        await page.mouse.move(0, 0);
      }
    }
    const minute = Math.round(shot.start + t * (shot.end - shot.start));
    await page.evaluate(({ minute, cloudTime, roomLevel }) => {
      const time = document.getElementById('preview-time');
      if (Number(time.value) !== minute) {
        time.value = minute;
        time.dispatchEvent(new Event('input'));
      }
      const dimmer = document.getElementById('notepad-dimmer');
      if (Number(dimmer.value) !== roomLevel) {
        dimmer.value = roomLevel;
        dimmer.dispatchEvent(new Event('input'));
      }
      const report = document.getElementById('weather-report');
      if (report.textContent.startsWith('Preview · ')) report.textContent = report.textContent.slice(10);
      for (const a of document.getAnimations()) {
        if (a.animationName !== 'sky-drift') continue;
        a.pause();
        a.currentTime = cloudTime;
      }
    }, {
      minute,
      // Start the moon shot at the window's two-dot setting, then turn the room off.
      roomLevel: shot.name === 'moon' ? Math.round(25 * Math.min(1, Math.max(0, (.72 - t) / .46))) : 100,
      cloudTime: 26000 + t * (shot.start === shot.end ? shot.seconds * 1000 : 54000),
    });
    const step = Math.round((i + 1) * 1000 / fps) - Math.round(i * 1000 / fps);
    await page.clock.runFor(step);
    const frame = path.join(dir, shot.name + '-' + String(i).padStart(3, '0') + '.jpg');
    await page.screenshot({ path: frame, quality: 93 });
    // The sun is still visible just above the photographed ridgeline at 6:13 PM.
    if (shot.name === 'sunset' && minute === 18 * 60 + 13) await copyFile(frame, path.join(dir, 'poster.jpg'));
  }
  if (shot.name === 'writing') {
    const pcm = await page.evaluate(async () => {
      if (document.documentElement.classList.contains('writing')) throw new Error('Writing shot ended mid-stroke');
      const { audio, live } = window.previewAudio;
      window.GlassSound = live;
      const samples = (await audio.startRendering()).getChannelData(0);
      if (!samples.some(value => Math.abs(value) > .001)) throw new Error('Writing soundtrack is silent');
      const pcm = Int16Array.from(samples, n => Math.round(Math.max(-1, Math.min(1, n)) * 32767));
      const bytes = new Uint8Array(pcm.buffer), chunks = [];
      for (let i = 0; i < bytes.length; i += 16384) chunks.push(String.fromCharCode(...bytes.subarray(i, i + 16384)));
      return btoa(chunks.join(''));
    });
    await writeFile(path.join(dir, 'marker.pcm'), Buffer.from(pcm, 'base64'));
  }
}

async function main() {
  const url = new URL('/glass/', process.argv[2]);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'glass-social-'));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, timezoneId: 'America/Denver' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const date = new Date('2026-03-23T18:00:00Z');
    await page.clock.install({ time: date });
    await page.clock.pauseAt(new Date(+date + 1000));
    await page.route('https://api.open-meteo.com/**', route => route.fulfill({ json: { current: {
      time: +date / 1000, weather_code: 1, wind_speed_10m: 8, temperature_2m: 55,
    } } }));
    // Articles keep their canonical image URLs. Film the images from this edition.
    await page.route('https://jesselumarie.com/blog/**', async route => {
      const image = new URL(route.request().url());
      const response = await page.request.get(new URL(image.pathname, url).href);
      await route.fulfill({response});
    });
    await page.goto(url.href, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    for (const shot of shots) await capture(page, dir, shot);
    if (errors.length) throw new Error(errors.join('\n'));
    // The last exposure blends back into the start of the first for a seamless loop.
    const input = shots.flatMap(({ name }) => ['-framerate', String(fps), '-i', path.join(dir, name + '-%03d.jpg')]);
    input.push('-f', 's16le', '-ar', String(sampleRate), '-ac', '1', '-i', path.join(dir, 'marker.pcm'));
    const blends = ['[0:v]split=2[shot0][loop]', `[loop]trim=duration=${overlap}[beginning]`];
    let offset = 0;
    for (let i = 1; i < shots.length; i++) {
      offset += shots[i - 1].seconds - overlap;
      blends.push(`[shot${i - 1}][${i}:v]xfade=duration=${overlap}:offset=${offset}[shot${i}]`);
    }
    const last = shots.length - 1;
    offset += shots[last].seconds - overlap;
    blends.push(`[shot${last}][beginning]xfade=duration=${overlap}:offset=${offset},trim=start=${overlap},setpts=PTS-STARTPTS,scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p[v]`);
    blends.push(`[${shots.length}:a]asplit=2[pen][loopPen]`,
      `[pen]atrim=start=${overlap},asetpts=PTS-STARTPTS,apad,atrim=duration=${offset - overlap}[written]`,
      `[loopPen]atrim=duration=${overlap},afade=t=in:d=${overlap}[firstStroke]`,
      '[written][firstStroke]concat=n=2:v=0:a=1[a]');
    const video = path.join(dir, 'window-film.mp4');
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...input, '-filter_complex', blends.join(';'), '-map', '[v]', '-map', '[a]',
      '-c:a', 'aac', '-b:a', '80k', '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709',
      '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', video]);
    await copyFile(video, path.join(output, 'window-film.mp4'));
    await copyFile(path.join(dir, 'poster.jpg'), path.join(output, 'window-poster.jpg'));
  } finally {
    await browser.close();
    await rm(dir, { recursive: true, force: true });
  }
}

main().catch(e => { console.error(e); process.exitCode = 1; });
