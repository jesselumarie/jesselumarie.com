// Serve landing_page locally, then run: node scripts/build_glass_preview.cjs http://localhost:8000
// Requires Playwright's Chromium browser and ffmpeg on PATH.
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { mkdtemp, copyFile, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const fps = 24;
const overlap = 0.75;
const output = path.resolve(__dirname, '../landing_page/glass');
// The west-facing window on March 23 has both a ridge sunset and a waxing crescent.
const shots = [
  { name: 'writing', code: 'high', start: 18 * 60 + 13, end: 18 * 60 + 13, seconds: 8 },
  { name: 'sunset', code: 'high', start: 18 * 60 + 13, end: 19 * 60 + 26, seconds: 5 },
  { name: 'moon', code: '0', start: 22 * 60 + 30, end: 23 * 60 + 37, seconds: 4.5 },
  { name: 'rain', code: '61', start: 16 * 60, end: 16 * 60, seconds: 6 },
  { name: 'snow', code: '71', start: 12 * 60, end: 12 * 60, seconds: 4 },
];

async function capture(page, dir, shot) {
  await page.evaluate(({ name, code, start }) => {
    const weather = document.getElementById('preview-weather');
    weather.value = code;
    weather.dispatchEvent(new Event('change'));
    const time = document.getElementById('preview-time');
    time.value = start;
    time.dispatchEvent(new Event('input'));
    if (name === 'writing') {
      document.getElementById('replay-writing').click();
      document.activeElement.blur();
    }
  }, shot);
  await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())));
  // Allow a shower to establish a mixture of pinned and running drops.
  if (shot.name === 'rain') await page.clock.runFor(18000);
  for (let i = 0; i < shot.seconds * fps; i++) {
    const t = i / (shot.seconds * fps - 1);
    const minute = Math.round(shot.start + t * (shot.end - shot.start));
    await page.evaluate(({ minute, cloudTime }) => {
      const time = document.getElementById('preview-time');
      if (Number(time.value) !== minute) {
        time.value = minute;
        time.dispatchEvent(new Event('input'));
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
      cloudTime: 26000 + t * (shot.start === shot.end ? shot.seconds * 1000 : 54000),
    });
    const step = Math.round((i + 1) * 1000 / fps) - Math.round(i * 1000 / fps);
    await page.clock.runFor(step);
    const frame = path.join(dir, shot.name + '-' + String(i).padStart(3, '0') + '.jpg');
    await page.screenshot({ path: frame, quality: 93 });
    // The sun is still visible just above the photographed ridgeline at 6:13 PM.
    if (shot.name === 'sunset' && minute === 18 * 60 + 13) await copyFile(frame, path.join(dir, 'poster.jpg'));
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
    await page.goto(url.href, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    for (const shot of shots) await capture(page, dir, shot);
    if (errors.length) throw new Error(errors.join('\n'));
    // The last exposure blends back into the start of the first for a seamless loop.
    const input = shots.flatMap(({ name }) => ['-framerate', String(fps), '-i', path.join(dir, name + '-%03d.jpg')]);
    const blends = ['[0:v]split=2[shot0][loop]', `[loop]trim=duration=${overlap}[beginning]`];
    let offset = 0;
    for (let i = 1; i < shots.length; i++) {
      offset += shots[i - 1].seconds - overlap;
      blends.push(`[shot${i - 1}][${i}:v]xfade=duration=${overlap}:offset=${offset}[shot${i}]`);
    }
    const last = shots.length - 1;
    offset += shots[last].seconds - overlap;
    blends.push(`[shot${last}][beginning]xfade=duration=${overlap}:offset=${offset},trim=start=${overlap},setpts=PTS-STARTPTS,scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p[v]`);
    const video = path.join(dir, 'window-film.mp4');
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...input, '-filter_complex', blends.join(';'), '-map', '[v]',
      '-an', '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709',
      '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', video]);
    await copyFile(video, path.join(output, 'window-film.mp4'));
    await copyFile(path.join(dir, 'poster.jpg'), path.join(output, 'window-poster.jpg'));
  } finally {
    await browser.close();
    await rm(dir, { recursive: true, force: true });
  }
}

main().catch(e => { console.error(e); process.exitCode = 1; });
