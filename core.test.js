import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreRound, compare, sevens, jolts, secondLook, pack, unpack, G } from './core.js';
import { review, bytesOf } from './review.js';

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

// A round where a foot lands softly at `at`: a short bump of `size` m/s2, the way a chest would feel it.
const landing = (at, size, deg = 1) => body(deg).map(p => ({ ...p, z: p.z + size * Math.exp(-(((p.t - at) / 0.05) ** 2)) }));
test('a hard landing is caught live', () => { const h = jolts(landing(8, 6)).find(p => p.hit); near(h.t, 8, 0.1); });
test('swaying alone is not a landing', () => assert.equal(jolts(body(3)).some(p => p.hit), false));
test('a soft landing slips past the live check and the second look finds it', () => {
  const s = landing(8, 1.6); assert.equal(jolts(s).some(p => p.hit), false);
  assert.equal(secondLook(s, 8.4).finding, 'missed'); assert.equal(secondLook(s, 12).finding, 'nothing');
});
test('the second look answers a mark that is out of range, already heard, or lost', () => {
  assert.equal(secondLook(body(1), 1).finding, 'outside'); assert.equal(secondLook(body(1), 20).finding, 'outside');
  assert.equal(secondLook(landing(8, 6), 8).finding, 'heard');
  assert.equal(secondLook(body(1).filter(p => p.t < 7 || p.t > 9.5), 8).finding, 'gap');
});
const file = (s, extra) => JSON.stringify({ mark: 8, recording: btoa(String.fromCharCode(...pack(s))), ...extra });
test('a recording survives packing', () => { const s = body(2), b = unpack(pack(s)); assert.equal(b.length, s.length); near(b[500].x, s[500].x, 0.001); near(b[500].t, s[500].t, 0.001); });
test('the agent admits a real miss and rejects the rest with a reason', () => {
  assert.equal(review(file(landing(8, 1.6)), true).admit, true);
  for (const [e, same] of [[file(body(1)), true], [file(landing(8, 1.6)), false], ['not json', true], [file([]), true], ['{}', true], [file(landing(8, 1.6), { simulated: true }), true], ['null', true]]) {
    const r = review(e, same); assert.equal(r.admit, false); assert.ok(r.reason.length > 20);
  }
});
test('a copied recording is refused even with bytes added or numbers changed', () => {
  const real = file(landing(8, 1.6)), old = [bytesOf(real)], longer = JSON.parse(real); longer.recording = btoa(atob(longer.recording) + 'x');
  assert.equal(review(JSON.stringify(longer), true).admit, false);
  const nudged = file(landing(8, 1.6).map((p, i) => i % 9 ? p : { ...p, y: p.y + .01 }));
  assert.match(review(nudged, true, false, old).reason, /copy/); assert.equal(review(file(landing(8, 1.7, 1.3)), true, false, old).admit, true);
});
