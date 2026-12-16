const test = require('node:test');
const assert = require('node:assert/strict');
const { sample, ribbon, visibleInk } = require('../landing_page/glass/drawing');

test('marker contact follows stylus pressure and gets finer during a quick mouse stroke', () => {
  const point = (x, time, pressure, type, last) => sample(x, 80, time, pressure, type, last, 400, 200);
  const down = point(40, 0, .5, 'mouse');
  assert.equal(down.x, .1);
  assert.equal(down.y, .4);
  assert.ok(point(70, 100, .8, 'pen').weight > point(70, 100, .2, 'pen').weight);
  assert.ok(point(70, 3, .5, 'mouse', down).weight < point(70, 90, .5, 'mouse', down).weight);
  assert.equal(point(40.1, 2, .5, 'mouse', down), null);
});

test('a tap leaves a closed nib print, repositioned with the glass on resize', () => {
  const tap = sample(40, 50, 1, .5, 'mouse', null, 200, 100);
  const path = (width, height) => ribbon([tap], width, height, 1, 0, false, 8);
  const start = d => d.match(/^M(-?[\d.]+) (-?[\d.]+)/).slice(1).map(Number);
  const normal = path(200, 100), resized = path(400, 150);
  assert.match(normal, /A.*A.*Z$/);
  const a = start(normal), b = start(resized);
  assert.ok(Math.abs(b[0] - a[0] - 40) < .02 && Math.abs(b[1] - a[1] - 25) < .02);
});

test('the same ink contact follows the displayed signature weight while the felt retains its size', () => {
  const tap = sample(40, 50, 1, .5, 'mouse', null, 200, 100);
  function diameter(signatureWidth, wiping) {
    const path = ribbon([tap], 200, 100, 1, 0, wiping, signatureWidth);
    return path.match(/A([\d.]+) ([\d.]+)/).slice(1).map(radius => 2 * Number(radius));
  }
  assert.deepEqual(diameter(8, false), [8, 8]);
  assert.deepEqual(diameter(3, false), [3, 3]);
  assert.deepEqual(diameter(3, true), diameter(8, true));
});

test('undo and redo reconstruct both ink layers across swipes, clearing, and replay', () => {
  const pen = { type: 'pen' }, wipe = { type: 'eraser' }, fresh = { type: 'pen' };
  const edits = [pen, wipe, { type: 'restore' }, { type: 'clear' }, fresh];
  assert.deepEqual(visibleInk(edits, 5), { guest: [fresh], wipes: [], cleared: true });
  assert.deepEqual(visibleInk(edits, 4), { guest: [], wipes: [], cleared: true });
  assert.deepEqual(visibleInk(edits, 3), { guest: [pen, wipe], wipes: [], cleared: false });
  assert.deepEqual(visibleInk(edits, 2), { guest: [pen, wipe], wipes: [wipe], cleared: false });
  assert.deepEqual(visibleInk(edits, 1), { guest: [pen], wipes: [], cleared: false });
  assert.deepEqual(visibleInk(edits, 0), { guest: [], wipes: [], cleared: false });
});

test('a scrub sounds on the first move and lifts dye across a soft edge even when it doubles back',
  {skip: !process.env.GLASS_TEST_URL}, async t => {
    const browser = await require('playwright').chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
    await page.goto(new URL('/glass/?weather=0', process.env.GLASS_TEST_URL).href);
    await page.addStyleTag({content: '.glass-surface { background: white } .glass-surface::before, .glass-surface::after { display: none }'});
    await page.evaluate(() => {
      window.contacts = [];
      window.GlassSound.wipe = (x, y) => window.contacts.push([x, y]);
    });
    await page.locator('#glass-pen').click();
    for (const x of [520, 760]) {
      await page.mouse.move(x, 410);
      await page.mouse.down();
      await page.mouse.move(x, 510, {steps: 15});
      await page.mouse.up();
    }

    const column = async x => {
      const png = await page.screenshot({clip: {x, y: 430, width: 1, height: 60}});
      return page.evaluate(async bytes => {
        const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], {type: 'image/png'}));
        const ctx = new OffscreenCanvas(1, 60).getContext('2d');
        ctx.drawImage(image, 0, 0);
        return Array.from(ctx.getImageData(0, 0, 1, 60).data).filter((_, i) => i % 4 === 0);
      }, [...png]);
    };
    const ink = await column(520);
    await page.locator('#glass-eraser').click();
    await page.mouse.move(450, 460);
    await page.mouse.down();
    await page.mouse.move(760, 460);
    assert.equal(await page.evaluate(() => window.contacts.length), 2, 'seed the felt position on contact');
    await page.mouse.move(450, 460);
    await page.mouse.up();
    const scrubbed = await column(520);
    assert.ok((await column(760))[30] > 250, 'the turn of a scrub clears the ink');
    assert.ok(scrubbed[30] > 250 && ink[30] < 150);
    assert.ok(scrubbed.filter((r, i) => r > ink[i] + 8 && r < 246).length >= 4, 'partly lifted pigment at the margins');
    await page.locator('#undo-glass').evaluate(button => button.click());
    assert.deepEqual(await column(520), ink);
    await page.locator('#redo-glass').evaluate(button => button.click());
    assert.deepEqual(await column(520), scrubbed);
  });

test('tools leave the sill and return on a bare tap, and the notepad stays planted',
  {skip: !process.env.GLASS_TEST_URL}, async t => {
    const browser = await require('playwright').chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
    await page.goto(new URL('/glass/?weather=0', process.env.GLASS_TEST_URL).href);
    const marker = page.locator('#glass-pen'), eraser = page.locator('#glass-eraser');
    const pad = page.locator('.sill-notepad');
    const pose = () => pad.evaluate(el => getComputedStyle(el, '::before').transform);
    const resting = await pose();
    await pad.hover();
    assert.equal(await pose(), resting);
    await pad.click();
    assert.equal(await pose(), resting);
    await pad.click();

    const visible = el => el.evaluate(button => [
      getComputedStyle(button, '::before').opacity,
      getComputedStyle(button.querySelector('.sill-footprint')).opacity,
    ]);
    await marker.click();
    assert.deepEqual(await visible(marker), ['0', '0']);
    await eraser.click();
    assert.deepEqual(await visible(marker), ['1', '1']);
    assert.deepEqual(await visible(eraser), ['0', '0']);
    await page.mouse.move(720, 425);
    await page.mouse.down();
    await page.mouse.move(720, 894, {steps: 4});
    await page.mouse.up();
    assert.equal(await eraser.getAttribute('aria-pressed'), 'true');
    await page.mouse.click(720, 894);
    assert.deepEqual(await visible(eraser), ['1', '1']);
    assert.equal(await page.locator('.pane').getAttribute('data-tool'), null);
    await marker.press('Space');
    await page.keyboard.press('Escape');
    assert.equal(await marker.getAttribute('aria-pressed'), 'false');

    const phone = await browser.newPage({hasTouch: true, viewport: {width: 320, height: 568}});
    await phone.goto(page.url());
    await phone.locator('#glass-pen').tap();
    // Tap the felt itself, below the center of its taller button.
    const padBase = await phone.locator('#glass-eraser .sill-footprint').boundingBox();
    await phone.touchscreen.tap(padBase.x + padBase.width / 2, padBase.y - 6);
    assert.equal(await phone.locator('.pane').getAttribute('data-tool'), 'eraser');
    await phone.touchscreen.tap(155, 562);
    assert.equal(await phone.locator('.pane').getAttribute('data-tool'), null);
  });
