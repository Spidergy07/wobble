// Every spoken line. tools/make_voice.py turns these into voice/<id>.wav.
// Until a file exists the phone's own voice reads the line.
export const STARTS = [93, 87, 101, 96];
export const LINES = {
  setup: 'Stand next to a wall. Hold the phone flat against your chest, with both hands.',
  round1: 'Round one. When you hear the beep, lift one foot and count up from one, out loud.',
  ...Object.fromEntries(STARTS.map(n => [`round2-${n}`, `Round two. Same leg. This time, start at ${n}, and keep taking away seven, out loud.`])),
  round3: 'Last round. Same leg. Count up from one again.',
  rest: 'Foot down. Take a breath.',
  stepped: 'That was a step. Foot down, and rest.',
  finish: 'All done. Have a look at your water.',
};
