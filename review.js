// What Wobble's agent does with a report. Same code on the server and in the tests, and anyone can rerun it on a public report.
import { unpack, secondLook, SETTLE, STANDOUT } from './core.js';

export const ROUNDS = ['Counting', 'Maths', 'Counting again'];
export const bytesOf = evidence => { try { return Uint8Array.from(atob(JSON.parse(evidence).recording), c => c.charCodeAt(0)); } catch { return new Uint8Array(); } };

// The contract refuses the same file twice. This catches the same file with a few numbers changed.
export function copied(bytes, earlier) {
  const words = b => new BigInt64Array(b.slice(0, b.length - b.length % 8).buffer), mine = words(bytes);
  return earlier.some(b => { const old = new Set(words(b)); return mine.filter(w => old.has(w)).length > mine.length / 4; });
}

// evidence: the JSON published with the report. sameRecording: does the recording match the hash in the contract?
// earlier: the recordings of older reports.
export function review(evidence, sameRecording, practice, earlier = []) {
  const no = reason => ({ admit: false, reason });
  const bytes = bytesOf(evidence); let samples, mark;
  try {
    const e = JSON.parse(evidence); mark = e.mark;
    if (e.simulated && !practice) return no('This came from the simulated sensor, not from a person.');
    if (typeof mark !== 'number') throw Error();
    samples = unpack(bytes);
    if (bytes.length % 8 || samples.length < 2 || samples.some((p, i) => i && p.t < samples[i - 1].t)) throw Error();
  } catch { return no('The report has no recording that can be read.'); }
  if (!sameRecording) return no('The recording does not match the one the report was filed with.');
  if (copied(bytes, earlier)) return no('This is a copy of a recording that was already reported.');
  const look = secondLook(samples, mark), n = v => v.toFixed(1);
  switch (look.finding) {
    case 'missed': return { admit: true, reason: `You are right. The jolt near ${n(mark)} seconds was ${n(look.peak / look.usual)} times your own movement in that round, and Wobble let it pass.` };
    case 'heard': return no(`Wobble did record a step, at ${n(look.at)} seconds.`);
    case 'outside': return no(`The mark is outside the scored part of the round, which ran from ${SETTLE} to ${n(look.ends)} seconds.`);
    case 'gap': return no('Too much of the recording is missing around the mark to tell.');
    default: return no(`The biggest jolt near ${n(mark)} seconds was ${n(look.peak)} m/s², ${n(look.peak / look.usual)} times your own movement in that round. A landing would be at least ${STANDOUT} times.`);
  }
}
