const test = require('node:test');
const assert = require('node:assert/strict');
const { paperProfile, projectStrip } = require('../landing_page/glass/page-turn.js');

test('a dragged page lifts the ribbon without moving the close target or reflowing the print', {skip: !process.env.GLASS_TEST_URL}, async t => {
  const browser = await require('playwright').chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 393, height: 765}});
  await page.goto(new URL('/glass/#book/about', process.env.GLASS_TEST_URL).href);
  const card = page.locator('#book-leaf .book-card');
  await card.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const top = await card.evaluate(el => el.offsetTop);
  const spread = await page.locator('.book-spread').boundingBox();
  const button = page.locator('#book-close');
  const target = await button.boundingBox();
  const x = spread.x + spread.width - 6, y = spread.y + spread.height * .75;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - spread.width * .25, y);
  assert.deepEqual(await button.boundingBox(), target);
  const ribbon = button.locator('.book-ribbon');
  assert.ok(await ribbon.count() && (await ribbon.boundingBox()).y < target.y - 5, 'the fabric folds above the binding');
  assert.equal(await page.locator('.book-strip-face .book-card').first().evaluate(el => el.offsetTop), top);
  await page.mouse.move(x - 9, y);
  await page.mouse.up();
  await page.waitForSelector('#glass-book[data-page="about"]:not([data-turning])');
  assert.equal((await ribbon.boundingBox()).y, target.y);
  await button.click();
  await page.waitForSelector('#glass-book', {state: 'hidden'});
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
