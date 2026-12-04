const test = require('node:test');
const assert = require('node:assert/strict');
const { plushBody } = require('../landing_page/glass/moogle.js');

function toy(ledges = []) {
  return plushBody(75, 96, 50, {left: 5, right: 550, top: 0, floor: 540, ledges});
}

function advance(body, seconds, hand) {
  for (let i = 0; i < Math.round(seconds * 120); i++) body.step(1 / 120, hand);
}

test('the cloth hangs from the point you grabbed and carries momentum out of the hand', () => {
  for (const side of [-1, 1]) {
    const body = toy();
    body.grab(body.x + side * 20, body.y - 32);
    advance(body, 2.4, {x: 210, y: 190});
    assert.ok(body.angle * side < -.25, 'the bottom swings under the chosen ear');
    assert.ok(Math.abs(body.x - 210) < 5);
    assert.ok(body.y > 220 && body.y < 240);
    advance(body, .08, {x: 285, y: 165});
    const release = {x: body.x, y: body.y};
    advance(body, .04);
    assert.ok(body.x > release.x && body.y < release.y, 'a toss continues in the release direction');
    advance(body, 4);
    assert.ok(body.asleep);
    assert.ok(Math.abs(body.angle) < .02);
    assert.ok(Math.abs(body.y + 96 * .36 - 540) < .1);
    assert.ok(body.x >= 42 && body.x <= 513, 'the plush stays on the sill');
  }
});

test('landing on the book puts weight on its cover and damps the bounce', () => {
  const body = toy([{left: 190, right: 280, y: 513}]);
  body.x = 235;
  body.y -= 230;
  let contact = false;
  for (let i = 0; i < 480; i++) {
    body.step(1 / 120);
    assert.ok(body.y + 96 * .36 <= 513.01);
    contact ||= body.squash > .025;
  }
  assert.ok(contact, 'the soft body compresses on impact');
  assert.ok(body.asleep);
  assert.ok(Math.abs(body.y + 96 * .36 - 513) < .1);
});
