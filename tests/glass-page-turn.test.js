const test = require('node:test');
const assert = require('node:assert/strict');
const { paperProfile, projectStrip } = require('../landing_page/glass/page-turn.js');

test('the ribbon stays sewn to the spine while the loose end lifts, reverses and settles', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  for (const [width, height] of [[393, 765], [1280, 820]]) {
    const page = await browser.newPage({viewport: {width, height}});
    await page.goto(new URL('/glass/#book/about', process.env.GLASS_TEST_URL).href);
    const card = page.locator('#book-leaf .book-card');
    await card.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const top = await card.evaluate(el => el.offsetTop);
    const paper = await page.locator('.book-paper').boundingBox();
    const button = page.locator('#book-close');
    const target = await button.boundingBox();
    const ribbon = page.locator('.book-ribbon');
    assert.ok(await ribbon.evaluate(el => !el.closest('button')), 'fabric belongs to the binding');
    const ends = () => ribbon.evaluate((el, top) => {
      const box = el.getBoundingClientRect();
      const {width, height} = el;
      const pixels = el.getContext('2d').getImageData(0, 0, width, height).data;
      let start, bottom, root;
      for (let y = 0; y < height; y++) {
        let count = 0, xSum = 0;
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (pixels[i+3] > 200 && pixels[i] > pixels[i+1] * 1.5) { count++; xSum += x; }
        }
        if (!count) continue;
        if (start && bottom !== y - 1) throw Error('gap in the ribbon');
        start ??= {x: box.x + box.width * xSum / count / width, y: box.y + box.height * y / height};
        if (Math.abs(box.y + box.height * y / height - top) <= 1) root = box.x + box.width * xSum / count / width;
        bottom = y;
      }
      return {start, root, tip: box.y + box.height * bottom / height};
    }, paper.y);
    const rest = await ends();
    assert.ok(Math.abs(rest.start.x - paper.x) < 4 && Math.abs(rest.start.y - paper.y) < 5);
    assert.ok(rest.tip > paper.y + paper.height + 9 && rest.tip < height);
    const x = paper.x + paper.width - 6, y = paper.y + paper.height * .75;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (const fraction of [.10, .36, .48, .67, .48, .10]) {
      await page.mouse.move(x - paper.width * fraction, y);
      const moving = await ends();
      assert.ok(Math.abs(moving.root - paper.x) < 4, 'sewing stays on the spine');
      if (fraction === .10) assert.ok(moving.tip < rest.tip - 25 && moving.tip > paper.y + 30);
      else {
        assert.ok(moving.tip <= paper.y + 2, 'the page must clear the tape as it crosses the spine');
        assert.ok(moving.start.y < paper.y - 5, 'the fold should be visible over the headband');
      }
    }
    assert.deepEqual(await button.boundingBox(), target);
    assert.equal(await page.locator('.book-strip-face .book-card').first().evaluate(el => el.offsetTop), top);
    await page.mouse.move(x - 9, y);
    await page.mouse.up();
    await page.waitForSelector('#glass-book[data-page="about"]:not([data-turning])');
    assert.deepEqual(await ends(), rest);
    await button.click();
    await page.waitForSelector('#glass-book', {state: 'hidden'});
    await page.close();
  }
});

test('a printed sheet keeps its width at the spine and bends before it lands', () => {
  const width = 400, count = 8;
  for (const [p, end] of [[0, width], [1, -width]]) {
    const profile = paperProfile(width, count, p);
    assert.equal(profile[0].x, 0);
    assert.equal(profile[0].z, 0);
    assert(Math.abs(profile.at(-1).x - end) < .001);
    assert(Math.abs(profile.at(-1).z) < .001);
  }
  const mid = paperProfile(width, count, .42);
  assert(mid.at(-1).z > 100);
  assert(Math.abs(mid[1].angle - mid.at(-2).angle) > .35, 'a bowed leaf has different tangents along its width');
  for (let i = 0; i < count; i++) {
    assert(Math.abs(Math.hypot(mid[i+1].x-mid[i].x, mid[i+1].z-mid[i].z) - width/count) < .001);
  }
});

test('adjacent printed faces share their projected top and bottom edges on either side of the fold', () => {
  const width = 420, step = width / 8, height = 590;
  for (const progress of [.28, .56, .78]) {
    const curve = paperProfile(width, 8, progress);
    curve.forEach((point,i) => { point.y = -18 * (i / 8) ** 1.6; });
    let previous;
    for (let i = 0; i < 8; i++) {
      const {frontFacing, matrix: m} = projectStrip(curve[i], curve[i+1], step, width * 8, height / 2);
      const point = (x,y) => {
        const w = m[3] * x + m[15];
        return [(m[0] * x + m[12]) / w, (m[1] * x + y + m[13]) / w];
      };
      const bound = frontFacing ? 0 : step, free = step - bound;
      const start = [point(bound,0),point(bound,height)].flat();
      if (previous) start.forEach((n,j) => assert(Math.abs(n - previous[j]) < .001));
      previous = [point(free,0),point(free,height)].flat();
      assert(point(step,0)[0] >= point(0,0)[0], 'print always reads left to right');
    }
  }
});
