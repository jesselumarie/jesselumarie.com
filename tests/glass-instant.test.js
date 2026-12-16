const {test} = require('node:test');
const assert = require('node:assert/strict');

// Check the exported JPEG itself. The print density is stored in pixels/cm.
async function checkFilm(page, width, height) {
  const [w, h, units, x, y] = await page.locator('#instant-print').evaluate(async img => {
    const bytes = await (await fetch(img.src)).arrayBuffer();
    const data = new DataView(bytes);
    return [img.naturalWidth, img.naturalHeight, data.getUint8(13), data.getUint16(14), data.getUint16(16)];
  });
  assert.deepEqual([w, h], [width * 24, height * 24], 'paper size at 24 px/mm');
  assert.deepEqual([units, x, y], [2, 240, 240], 'native print density');
}

test('the camera prints this pane locally, including marker strokes, and can retake after a wipe', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 393, height: 760}, hasTouch: true, reducedMotion: 'reduce'});
  const uploads = [];
  page.on('request', r => { if (r.method() === 'POST') uploads.push(r.url()); });
  await page.goto(new URL('/glass/?weather=0', process.env.GLASS_TEST_URL).href);
  await page.waitForSelector('.ridge-ready .landscape-ready');
  const camera = page.locator('#sill-camera');
  assert.equal(await camera.count(), 1);
  assert.match(await camera.getAttribute('aria-label'), /Instax Mini 12/i);
  const pane = await page.locator('.pane').boundingBox();
  const mark = async selector => {
    await page.locator(selector).tap();
    await page.mouse.move(pane.x + 70, pane.y + pane.height * .55);
    await page.mouse.down();
    await page.mouse.move(pane.x + pane.width - 70, pane.y + pane.height * .55, {steps: 18});
    await page.mouse.up();
    await page.locator(selector).tap();
  };
  const take = async () => {
    await camera.tap();
    await page.getByRole('button', {name: 'Press shutter'}).tap({timeout: 2500});
    await page.waitForSelector('#instant[data-step="ready"]', {timeout: 6000});
    await checkFilm(page, 54, 86);
    const response = await page.locator('#instant-save').evaluate(async a => {
      const jpeg = await (await fetch(a.href)).blob();
      const img = await createImageBitmap(jpeg);
      const ctx = new OffscreenCanvas(200, 300).getContext('2d');
      ctx.drawImage(img, 0, 0, 200, 300);
      const pixels = ctx.getImageData(60, 133, 80, 38).data;
      const green = Array.from(pixels).filter((v, i) => i % 4 === 1);
      return [jpeg.type, Math.min(...green)];
    });
    await page.locator('#instant-close').tap();
    await page.locator('#instant').waitFor({state:'hidden'});
    return response;
  };
  await mark('#glass-pen');
  const [type, ink] = await take();
  assert.equal(type, 'image/jpeg');
  await mark('#glass-eraser');
  const clean = await take();
  assert.ok(clean[1] > ink + 20, 'the second print shows the cleared sky');
  assert.deepEqual(uploads, []);
});

test('Send to Jesse shares the reviewed JPEG once, with a retry after a rate limit', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({reducedMotion: 'reduce'});
  const posts = [];
  await page.route('**/*', async route => {
    const request = route.request();
    if (request.method() !== 'POST') return route.continue();
    posts.push(request.postDataBuffer());
    await route.fulfill({status: posts.length === 1 ? 429 : 204});
  });
  await page.goto(new URL('/glass/?weather=2', process.env.GLASS_TEST_URL).href);
  await page.waitForSelector('.ridge-ready .landscape-ready');
  await page.locator('#sill-camera').press('Enter', {timeout: 2500});
  await page.waitForSelector('#instant[data-step="aim"]', {timeout: 2500});
  assert.equal(await page.locator('#instant-print').getAttribute('src'), null);
  await page.keyboard.press('Space');
  await page.waitForSelector('#instant[data-step="ready"]', {timeout: 6000});
  await checkFilm(page, 72, 86);
  assert.match(await page.locator('#sill-camera').getAttribute('aria-label'), /Instax Square SQ1/i);
  const jpeg = await page.locator('#instant-print').evaluate(async el =>
    (await (await fetch(el.src)).blob()).size);
  await page.mouse.click(30, 120);
  const message = page.getByRole('textbox', {name: 'Message to Jesse'});
  const text = 'Hello from Boulder!\nBeautiful view ☀️';
  await message.fill(text, {timeout: 2000});
  await page.getByRole('button', {name: 'Show photo'}).click();
  await page.locator('#instant-print').click();
  assert.equal(await message.inputValue(), text);
  assert.equal(posts.length, 0);
  const send = page.locator('#instant-send');
  await send.click();
  await page.getByRole('status').filter({hasText: /try again later/i}).waitFor({timeout: 2500});
  await send.click();
  await page.waitForSelector('#instant-send:disabled', {timeout: 2500});
  await page.waitForFunction(() => document.querySelector('#instant-send').textContent === 'Sent', null, {timeout: 2500});
  assert.equal(posts.length, 2);
  const body = JSON.parse(posts[0]);
  assert.equal(body.message, text);
  assert.equal(Buffer.from(body.photo, 'base64').length, jpeg);
  assert.deepEqual(posts[0], posts[1]);
  assert.equal(await message.evaluate(el => el.readOnly), true);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sill-camera:focus', {timeout: 2000});
  await page.setViewportSize({width: 844, height: 390});
  await page.getByRole('button', {name: /Instax Mini 12/i}).click({timeout: 2500});
  await page.locator('#instant-shutter').click({timeout: 2500});
  await page.waitForSelector('#instant[data-step="ready"]', {timeout: 6000});
  await checkFilm(page, 86, 54);
  await page.locator('#instant-print').click();
  assert.equal(await message.inputValue(), '');
  await message.fill('Keep this draft');
  await page.locator('#instant-retake').click();
  await page.mouse.click(150, 130);
  await page.waitForSelector('#instant[data-step="ready"]', {timeout: 6000});
  await page.locator('#instant-print').click();
  assert.equal(await message.inputValue(), 'Keep this draft');
  assert.equal(posts.length, 2);
});
