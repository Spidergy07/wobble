import test from 'node:test';
import assert from 'node:assert/strict';
import { start, act, skip, live, total, NEED } from './play-rules.js';
const run = (...steps) => steps.reduce((s, x) => { const n = typeof x === 'number' ? skip(s, x) : act(s, ...x); assert.equal(total(n), total(start())); assert.ok(n.promise.bond >= n.promise.locked); return n; }, start());
const R = ['ann', 'report', 'A'], NO = ['agent', 'reject', 0], SUE = ['ann', 'goToCourt', 0];
const votes = (...v) => v.map((c, i) => [`juror${i + 1}`, 'vote', 0, c]);
const refuses = (steps, last, why) => assert.throws(() => act(run(...steps), ...last), { message: why });

test('admit, silence and a dropped case', () => {
  let s = run(R, ['agent', 'admit', 0]); assert.equal(s.wallets.ann, 520); assert.equal(s.promise.bond, 225); assert.equal(live(s), false);
  assert.equal(live(act(s, 'agent', 'topUp')), true);
  s = run(R, 60, ['ben', 'admit', 0]); assert.equal(s.wallets.ann, 520); assert.equal(s.wallets.ben, 500);
  s = run(R, NO, 60, ['ben', 'closeRejected', 0]); assert.equal(s.wallets.agent, 1005); assert.equal(s.wallets.ann, 495); assert.equal(live(s), true);
});
test('the three rulings', () => {
  let s = run(R, NO, SUE, ...votes(1, 2, 1)); assert.equal(s.wallets.ann, 520); assert.equal(s.promise.bond, 0); assert.equal(s.promise.struck, true); assert.equal(live(s), false);
  s = run(R, NO, SUE, ...votes(2, 1, 2)); assert.equal(s.wallets.ann, 270); assert.equal(s.wallets.agent, 1005); assert.equal(live(s), true);
  for (const v of [[0, 1, 2], [0, 0, 1]]) { s = run(R, NO, SUE, ...votes(...v)); assert.equal(s.wallets.ann, 275); assert.equal(live(s), true); }
});
test('refusals, in the words of the contract', () => {
  refuses([R], ['ben', 'report', 'A'], 'Already reported');
  refuses([R], ['ben', 'report', 'B'], 'Bond is fully reserved');
  refuses([R], ['ben', 'admit', 0], 'Only the agent, until time runs out');
  refuses([R], ['ann', 'reject', 0], 'Not yours to answer');
  refuses([R, 60], ['agent', 'reject', 0], 'Too late: silence counted as admitting');
  refuses([R, NO], ['ben', 'goToCourt', 0], 'Not yours, or not rejected');
  refuses([R, NO, 60], SUE, 'Too late');
  refuses([R, NO], ['ben', 'closeRejected', 0], 'Not yet');
  refuses([R, NO, SUE], ['ann', 'vote', 0, 1], 'Not a juror on an open case');
  refuses([R, NO, SUE, ['juror1', 'vote', 0, 1]], ['juror1', 'vote', 0, 1], 'Already voted');
  refuses([R, NO, SUE, ...votes(1, 1, 1)], ['ben', 'report', 'B'], 'Promise ended');
  refuses([], ['agent', 'withdrawBond'], 'Still standing behind it');
});
test('retiring, and two reports at once after a top-up', () => {
  let s = run(['agent', 'retire'], R); assert.equal(live(s), false); assert.equal(s.promise.locked, NEED);
  refuses([['agent', 'retire'], 60], R, 'Promise ended');
  s = run(['agent', 'retire'], 60, ['agent', 'withdrawBond']); assert.equal(s.wallets.agent, 1245);
  s = run(['agent', 'topUp'], R, ['ben', 'report', 'B'], NO, SUE, ...votes(1, 1, 2)); assert.equal(s.promise.bond, NEED); assert.equal(s.promise.locked, NEED);
  s = act(s, 'agent', 'admit', 1); assert.equal(s.wallets.ben, 520);
  assert.equal(act(s, 'agent', 'withdrawBond').promise.bond, 0);
});
