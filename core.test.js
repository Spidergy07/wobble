import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreRound, compare, sevens, G } from './core.js';

// A body tilting as a slow sine of `deg` degrees, phone held at any fixed angle to the chest.
function body(deg, { hz = 0.4, seconds = 15, rate = 60, pitch = 0, tremor = 0 } = {}) {
  return Array.from({ length: seconds * rate }, (_, i) => {
    const t = i / rate, a = deg * Math.PI / 180 * Math.sin(2 * Math.PI * hz * t);
    const x = G * Math.sin(a) + tremor * Math.sin(2 * Math.PI * 25 * t), y0 = G * Math.cos(a);
    return { t, x, y: y0 * Math.cos(pitch), z: y0 * Math.sin(pitch) };
  });
}
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} not within ${tol} of ${b}`);

test('recovers a known tilt', () => near(scoreRound(body(3)).sway, 3 / Math.SQRT2, 0.12));
test('does not depend on how the phone is angled', () => near(scoreRound(body(2, { pitch: 0.9 })).sway, scoreRound(body(2)).sway, 0.02));
test('ignores 25 Hz tremor and voice buzz', () => near(scoreRound(body(2, { tremor: 0.5 })).sway, scoreRound(body(2)).sway, 0.12));
test('perfectly still scores zero', () => near(scoreRound(body(0)).sway, 0, 1e-6));
test('works at 30 samples a second too', () => near(scoreRound(body(3, { rate: 30 })).sway, scoreRound(body(3)).sway, 0.08));
test('an early step leaves sway unscored', () => {
  const r = scoreRound(body(2), 6);
  assert.equal(r.sway, null); assert.equal(r.held, 6);
});

const R = (sway, held = 15) => ({ sway, held });
test('clear increase', () => { const c = compare(R(1), R(1.5), R(1.05)); assert.equal(c.kind, 'more'); near(c.change, 0.463, 0.001); });
test('clear decrease', () => assert.equal(compare(R(1), R(0.6), R(1)).kind, 'less'));
test('a change inside the quiet-round gap is not called clear', () => assert.equal(compare(R(1), R(1.3), R(1.5)).kind, 'unclear'));
test('under ten percent is never clear', () => assert.equal(compare(R(1), R(1.09), R(1)).kind, 'unclear'));
test('stepping down only during maths is reported as time', () => assert.equal(compare(R(1), R(null, 6), R(1)).kind, 'stepped'));
test('a failed quiet round gives no comparison', () => assert.equal(compare(R(null, 5), R(1), R(1)).kind, 'unscored'));
test('sevens', () => assert.deepEqual(sevens(93, 3), [86, 79, 72]));
test('stepping down in maths is reported even when enough was scored', () => assert.equal(compare(R(1), R(1.05, 10), R(1)).kind, 'stepped'));
test('stepping down later in maths than in counting is not blamed on maths', () => assert.notEqual(compare(R(1, 9), R(1.5, 12), R(1, 9)).kind, 'stepped'));
test('the landing jolt is not scored as sway', () => {
  const s = body(1).map(p => p.t > 11.8 ? { ...p, x: p.x + 6 } : p);
  near(scoreRound(s, 12).sway, scoreRound(body(1), 12).sway, 0.02);
});
test('a gap in sensor data gives no sway instead of a guess', () => assert.equal(scoreRound(body(2, { rate: 5 })).sway, null));
