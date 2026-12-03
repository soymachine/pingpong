import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ballisticShot, stepBall, TABLE, type Ball } from './physics.ts';

function firstEvent(ball: Ball) {
  for (let i = 0; i < 240 * 5; i++) {
    const ev = stepBall(ball);
    if (ev) return ev;
  }
  throw new Error('sin evento');
}

test('el tiro asistido bota en el campo contrario cerca del objetivo', () => {
  for (const [tx, tz, T] of [
    [0, -0.6, 0.6],
    [0.6, -1.2, 0.45],
    [-0.6, -0.45, 0.85],
  ]) {
    const from = { x: 0.2, y: 0.95, z: 1.45 };
    const ball: Ball = { pos: { ...from }, vel: ballisticShot(from, tx, tz, T), spin: { x: 0, y: 0, z: 0 } };
    const ev = firstEvent(ball);
    assert.deepEqual(ev, { type: 'bounce', side: -1 });
    assert.ok(Math.abs(ball.pos.x - tx) < 0.15, `x ${ball.pos.x} vs ${tx}`);
    assert.ok(Math.abs(ball.pos.z - tz) < 0.25, `z ${ball.pos.z} vs ${tz}`);
  }
});

test('la simulación es determinista', () => {
  const make = (): Ball => ({ pos: { x: 0, y: 1, z: 1.4 }, vel: { x: 0.4, y: 1.5, z: -4 }, spin: { x: -60, y: 0, z: 10 } });
  const a = make();
  const b = make();
  for (let i = 0; i < 400; i++) {
    stepBall(a);
    stepBall(b);
  }
  assert.deepEqual(a, b);
});

test('un tiro raso choca con la red', () => {
  const ball: Ball = { pos: { x: 0, y: TABLE.height + 0.1, z: 0.2 }, vel: { x: 0, y: 0, z: -4 }, spin: { x: 0, y: 0, z: 0 } };
  assert.equal(firstEvent(ball).type, 'net');
});
