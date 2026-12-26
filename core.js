// Sway maths. No DOM here, so it can be tested in Node.
export const G = 9.81;
export const SETTLE = 3;      // seconds after the beep that are not scored
export const MEASURE = 12;    // scored seconds per round
export const MIN_SCORED = 5;  // fewer scored seconds than this and sway is not compared
export const FLOOR = 0.10;    // differences under 10% are never called clear
export const STEP_JOLT = 2.5; // m/s2. shortcut: hand-set, tune once real step-downs are recorded

const LANDING = 0.75;         // seconds dropped before a foot came down, so the landing is not scored as sway

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = a => Math.sqrt(dot(a, a));

// One-pole low-pass at ~3 Hz: keeps body sway, drops hand tremor and voice buzz.
export function lowpass(samples, hz = 3) {
  const out = []; let p = null;
  for (const s of samples) {
    if (!p) p = { ...s };
    else {
      const dt = Math.max(0, s.t - p.t), k = 1 - Math.exp(-2 * Math.PI * hz * dt);
      p = { t: s.t, x: p.x + k * (s.x - p.x), y: p.y + k * (s.y - p.y), z: p.z + k * (s.z - p.z) };
    }
    out.push(p);
  }
  return out;
}

// samples: [{t seconds from beep, x, y, z in m/s2 including gravity}], end: when the foot came down or time ran out.
// Returns sway as RMS tilt in degrees, plus the trace used to draw the water print.
export function scoreRound(samples, end = SETTLE + MEASURE) {
  const s = lowpass(samples).filter(p => p.t >= SETTLE && p.t <= (end < SETTLE + MEASURE ? end - LANDING : end));
  const held = Math.max(0, Math.min(end, SETTLE + MEASURE));
  const scored = s.length > 1 ? s.at(-1).t - s[0].t : 0;
  if (scored < MIN_SCORED || s.length < 20 * MIN_SCORED) return { held, scored, sway: null, trace: [] };
  const m = ['x', 'y', 'z'].map(k => s.reduce((a, p) => a + p[k], 0) / s.length);
  const n = len(m), u = m.map(v => v / n);
  const trace = s.map(p => {
    const d = [p.x - m[0], p.y - m[1], p.z - m[2]], v = dot(d, u);
    const h = len([d[0] - v * u[0], d[1] - v * u[1], d[2] - v * u[2]]);   // part across gravity
    return Math.atan2(h, n) * 180 / Math.PI;
  });
  return { held, scored, trace, sway: Math.sqrt(trace.reduce((a, v) => a + v * v, 0) / trace.length) };
}

// Quiet, maths, quiet. The gap between the two quiet rounds is this person's own noise today.
export function compare(quiet1, maths, quiet2) {
  const quietHeld = (quiet1.held + quiet2.held) / 2;
  if (maths.held < Math.min(quiet1.held, quiet2.held) - 1) return { kind: 'stepped', quietHeld, mathsHeld: maths.held };
  if ([quiet1, maths, quiet2].some(r => r.sway === null)) return { kind: 'unscored', quietHeld, mathsHeld: maths.held };
  const base = (quiet1.sway + quiet2.sway) / 2;
  const change = maths.sway / base - 1;
  const noise = Math.max(FLOOR, Math.abs(quiet1.sway - quiet2.sway) / base);
  return { kind: Math.abs(change) <= noise ? 'unclear' : change > 0 ? 'more' : 'less', change, noise, base, quietHeld, mathsHeld: maths.held };
}

export const sevens = (start, n = 9) => Array.from({ length: n }, (_, i) => start - 7 * (i + 1));
