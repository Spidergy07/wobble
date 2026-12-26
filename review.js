// What Wobble's agent does with a report. Same code on the server and in the tests, and anyone can rerun it on a public report.
import { unpack, secondLook, SETTLE, STANDOUT } from './core.js';

export const ROUNDS = ['Counting', 'Maths', 'Counting again'];

// evidence: the JSON published with the report. sameRecording: does the recording match the hash in the contract?
export function review(evidence, sameRecording, practice) {
  const no = reason => ({ admit: false, reason });
  let samples, mark;
  try {
    const e = JSON.parse(evidence); mark = e.mark;
    if (e.simulated && !practice) return no('This came from the simulated sensor, not from a person.');
    if (typeof mark !== 'number') throw Error();
    samples = unpack(Uint8Array.from(atob(e.recording), c => c.charCodeAt(0)));
    if (samples.length < 2 || samples.some((p, i) => i && p.t < samples[i - 1].t)) throw Error();
  } catch { return no('The report has no recording that can be read.'); }
  if (!sameRecording) return no('The recording does not match the one the report was filed with.');
  const look = secondLook(samples, mark), n = v => v.toFixed(1);
  switch (look.finding) {
    case 'missed': return { admit: true, reason: `You are right. The jolt near ${n(mark)} seconds was ${n(look.peak / look.usual)} times your own movement in that round, and Wobble let it pass.` };
    case 'heard': return no(`Wobble did record a step, at ${n(look.at)} seconds.`);
    case 'outside': return no(`The mark is outside the scored part of the round, which ran from ${SETTLE} to ${n(look.ends)} seconds.`);
    case 'gap': return no('Too much of the recording is missing around the mark to tell.');
    default: return no(`The biggest jolt near ${n(mark)} seconds was ${n(look.peak)} m/s², ${n(look.peak / look.usual)} times your own movement in that round. A landing would be at least ${STANDOUT} times.`);
  }
}
