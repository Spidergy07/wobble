import { jolts, SETTLE, MEASURE, STEP_JOLT, NEAR } from './core.js';
const W = 340, H = 190, L = 6, B = 24, T = 26, END = SETTLE + MEASURE;
const x = t => L + t / END * (W - 2 * L), n = v => v.toFixed(1);

// How sharply the chest moved, second by second: one line, the level Wobble acts on, and the moment the person marked.
export function chart(samples, mark) {
  const all = jolts(samples).filter(p => p.t <= END), top = Math.max(STEP_JOLT * 1.25, ...all.filter(p => p.t > SETTLE).map(p => p.off));
  const y = v => T + (1 - Math.min(v, top) / top) * (H - T - B), step = Math.max(1, Math.floor(all.length / 450)), pts = [];
  for (let i = 0; i < all.length; i += step) { const p = all.slice(i, i + step).reduce((a, b) => b.off > a.off ? b : a); pts.push(`${n(x(p.t))} ${n(y(p.off))}`); }
  const from = x(Math.max(SETTLE, mark - NEAR)), to = x(Math.min(END, mark + NEAR));
  const seconds = [0, 3, 6, 9, 12, 15].map(t => `<text x="${n(x(t))}" y="${H - 6}" text-anchor="${t === 0 ? 'start' : t === END ? 'end' : 'middle'}">${t}${t === END ? ' s' : ''}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Chest jolts over ${END} seconds. The foot is marked at ${n(mark)} seconds.">
    <rect class="near" x="${n(from)}" y="${T}" width="${n(to - from)}" height="${H - T - B}"/>
    <path class="base" d="M${L} ${H - B}H${W - L}"/>
    <path class="level" d="M${L} ${n(y(STEP_JOLT))}H${W - L}"/><text x="${L}" y="14">Wobble hears a step above the dotted line</text>
    <path class="jolt" d="M${pts.join('L')}"/>
    <path class="at" d="M${n(x(mark))} ${T}V${H - B}"/>
    ${seconds}</svg>`;
}
