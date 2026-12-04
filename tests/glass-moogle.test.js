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
    const gripX = body.x + body.gripX * Math.cos(body.angle) - body.gripY * Math.sin(body.angle);
    const gripY = body.y + body.gripX * Math.sin(body.angle) + body.gripY * Math.cos(body.angle);
    assert.ok(Math.hypot(gripX - 210, gripY - 190) < .1, 'the pin stays with the fingertip');
    for (let i = 1; i <= 10; i++) {
      body.step(1 / 120, {x: 210 + 7.5 * i, y: 190 - 2.5 * i, vx: 900, vy: -300});
    }
    body.release({vx: 900, vy: -300});
    const release = {x: body.x, y: body.y};
    advance(body, .04);
    assert.ok(body.x > release.x && body.y < release.y, 'a toss continues in the release direction');
    advance(body, 4);
    assert.ok(body.asleep);
    assert.ok(body.y > 470 && body.y < 525, 'the stuffed body is supported by the sill');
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
    assert.ok(body.y + 96 * .36 <= 513.1);
    contact ||= body.squash > .025;
  }
  assert.ok(contact, 'the soft body compresses on impact');
  assert.ok(body.asleep);
  assert.ok(Math.abs(body.y + 96 * .36 - 513) < .1);
});

test('a quick release uses the sampled hand velocity even before another frame', () => {
  const body = toy();
  body.y = 235;
  body.grab(body.x + 16, body.y - 30);
  body.release({vx: 580, vy: -240});
  const x = body.x, y = body.y;
  body.step(1 / 120);
  assert.ok(body.x > x + 2 && body.y < y);
  assert.ok(body.spin > 1, 'tossing by the ear imparts spin');
});

test('a sideways fall can finish on its cheek instead of always standing up', () => {
  const body = toy();
  body.x = 280;
  body.y -= 170;
  body.angle = 1.8;
  advance(body, 4);
  assert.ok(body.asleep);
  assert.ok(Math.abs(Math.sin(body.angle)) > .65);
});

test('nudging the belly against the side of the book cannot teleport it onto the cover', () => {
  const body = toy([{left: 200, right: 350, y: 485}]);
  body.x = 151;
  body.vx = 820;
  body.asleep = false;
  let highest = body.y;
  for (let i = 0; i < 180; i++) { body.step(1 / 120); highest = Math.min(highest, body.y); }
  assert.ok(highest > 480);
  assert.ok(body.x < 200 && body.asleep);
});
