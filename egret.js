// The egret stands on the bond: ten coins cover one mistake and its court fee, white ones are reserved for open reports.
// Its raised foot comes down when step detection goes off. Shares are plain numbers, 1 = one mistake covered.
export function egret(bond, locked, on) {
  const coins = Math.max(0, Math.min(14, Math.round(bond * 10))), held = Math.round(locked * 10), up = coins * 5;
  const stack = Array.from({ length: coins }, (_, i) => `<ellipse class="coin${i < held ? ' held' : ''}" cx="70" cy="${246 - i * 5}" rx="34" ry="8"/>`).join('');
  const leg = on ? 'M182 268 L207 322 L166 338' : 'M182 268 L190 348 L194 428';
  return `<svg viewBox="0 0 140 256" aria-hidden="true">${stack}<g transform="translate(5 ${72 - up}) scale(.4)"><path class="leg" d="M163 268 L157 348 L152 428"/><path class="leg" d="${leg}"/><path class="toe" d="M152 428 L124 433 M152 428 L176 434"/><path class="white" d="M98 206 C112 176 160 168 204 192 C240 212 268 246 290 292 C262 282 240 284 222 290 C170 298 116 280 100 244 C94 230 93 216 98 206Z"/><path class="neck" d="M112 226 C74 204 76 166 106 142 C134 120 138 88 112 72"/><path class="white" d="M128 68 C126 50 98 48 86 62 L84 72 C96 85 124 86 128 68Z"/><path class="beak" d="M90 61 L22 75 L88 76Z"/><path class="line" d="M136 208 C176 204 220 226 262 274 M142 228 C176 228 206 242 236 272"/><circle class="eye" cx="97" cy="66" r="4"/></g></svg>`;
}
