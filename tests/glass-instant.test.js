const {test} = require('node:test');
const assert = require('node:assert/strict');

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
    await page.waitForSelector('#instant[data-step="ready"]', {timeout: 6000});
    const response = await page.locator('#instant-save').evaluate(async a => {
      const jpeg = await (await fetch(a.href)).blob();
      const img = await createImageBitmap(jpeg);
      const ctx = new OffscreenCanvas(200, 300).getContext('2d');
      ctx.drawImage(img, 0, 0, 200, 300);
      const pixels = ctx.getImageData(60, 133, 80, 38).data;
      const green = Array.from(pixels).filter((v, i) => i % 4 === 1);
      return [jpeg.type, img.width, img.height, Math.min(...green)];
    });
    await page.locator('#instant-close').tap();
    await page.locator('#instant').waitFor({state:'hidden'});
    return response;
  };
  await mark('#glass-pen');
  const [type, w, h, ink] = await take();
  assert.equal(type, 'image/jpeg');
  assert.ok(h > w && h >= 1000);
  assert.equal(w * 86, h * 54, 'portrait Mini film');
  await mark('#glass-eraser');
  const clean = await take();
  assert.ok(clean[3] > ink + 20, 'the second print shows the cleared sky');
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
  await page.getByRole('button', {name: /Instax Mini 12/i}).press('Enter', {timeout: 2500});
  await page.waitForSelector('#instant[data-step="ready"]', {timeout: 6000});
  const [w, h] = await page.locator('#instant-print').evaluate(el => [el.naturalWidth, el.naturalHeight]);
  assert.equal(h * 86, w * 54, 'landscape Mini film');
  const jpeg = await page.locator('#instant-print').evaluate(async el =>
    (await (await fetch(el.src)).blob()).size);
  assert.equal(posts.length, 0);
  const send = page.locator('#instant-send');
  await send.click();
  await page.getByRole('status').filter({hasText: /try again later/i}).waitFor({timeout: 2500});
  await send.click();
  await page.waitForSelector('#instant-send:disabled', {timeout: 2500});
  await page.waitForFunction(() => document.querySelector('#instant-send').textContent === 'Sent', null, {timeout: 2500});
  assert.equal(posts.length, 2);
  assert.equal(posts[0].length, jpeg);
  assert.deepEqual(posts[0], posts[1]);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sill-camera:focus', {timeout: 2000});
});
