import { SETTLE, MEASURE, footWatch, scoreRound, compare, sevens } from './core.js';
import { STARTS } from './lines.js';
import { unlock, say, hush, beep } from './voice.js';
import { config, standing } from './chain.js';
import { ROUNDS } from './review.js';

const $ = id => document.getElementById(id);
const wait = s => new Promise(r => setTimeout(r, s * 1000));
const query = new URLSearchParams(location.search);
const SIM = query.has('sim'), FAST = SIM && query.has('fast');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
$('sim').hidden = !SIM; document.body.classList.toggle('has-sim', SIM);

// The phone's back button returns to the first screen instead of leaving the site.
function show(id) {
  if (id !== 'home' && !history.state) history.pushState({ inside: true }, '');
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== id;
  document.body.dataset.screen = id;
  if (id === 'home') drawRecord();
  if (!rings.length) drawWater();
  scrollTo(0, 0);
  $(id).querySelector('h1').focus({ preventScroll: true });
}

/* ---- motion sensor ---- */
let onSample = null, lastSample = null, simSway = 1;
function take(x, y, z) { lastSample = performance.now(); onSample?.({ now: lastSample / 1000, x, y, z }); }
function motion(e) { const a = e.accelerationIncludingGravity; if (a && a.x !== null) take(a.x, a.y, a.z); }

async function startSensor() {
  if (SIM) {
    if (!startSensor.timer) startSensor.timer = setInterval(() => {
      const t = performance.now() / 1000, d = simSway * Math.PI / 180;
      const a = d * (Math.sin(2.4 * t) + .6 * Math.sin(5.1 * t + 1)), b = d * .7 * Math.sin(3.3 * t + 2);
      take(9.81 * Math.sin(a), 9.81 * Math.cos(a) * Math.cos(b), 9.81 * Math.sin(b));
    }, 16);
    return;
  }
  if (typeof DeviceMotionEvent === 'undefined') throw Error('This device has no motion sensor. Open wobble-check.vercel.app on your phone.');
  if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission() !== 'granted')
    throw Error('Wobble needs motion access to feel you sway. Close this tab, open it again, and tap Allow.');
  lastSample = null;
  addEventListener('devicemotion', motion);
  await wait(1.2);
  if (!lastSample) throw Error('No movement data is arriving. Open wobble-check.vercel.app on a phone, in Safari or Chrome.');
}
function stopSensor() { removeEventListener('devicemotion', motion); clearInterval(startSensor.timer); startSensor.timer = null; }

/* ---- pond: the bird leans with you, and leaning makes ripples ---- */
const water = $('water'), pen = water.getContext('2d'); let rings = [], lastRing = 0, shown = 0;
const home = () => history.state ? history.back() : show('home');
function size() { const d = Math.min(devicePixelRatio, 2); water.width = innerWidth * d; water.height = innerHeight * d; pen.setTransform(d, 0, 0, d, 0, 0); if (!rings.length) drawWater(); }
function ringAt(r, alpha) {
  const b = $('bird').getBoundingClientRect(), x = b.left + b.width * .507, y = b.top + b.height * .955;
  pen.globalAlpha = alpha; pen.strokeStyle = '#fff'; pen.lineWidth = 2.5;
  pen.beginPath(); pen.ellipse(x, y, r, r * .2, 0, 0, 7); pen.stroke();
}
function drawWater() {
  pen.clearRect(0, 0, innerWidth, innerHeight);
  const now = performance.now();
  rings = rings.filter(r => now - r.at < 1800);
  if (!rings.length) return ringAt(38, .7);
  for (const r of rings) { const k = (now - r.at) / 1800; ringAt(30 + k * (80 + r.push * 60), (1 - k) * Math.min(1, .25 + r.push * .4)); }
  requestAnimationFrame(drawWater);
}
function lean(deg, push) {
  shown += (Math.max(-24, Math.min(24, deg * (calm ? 1 : 4))) - shown) * (push ? .25 : 1);
  $('lean').style.transform = `rotate(${shown.toFixed(2)}deg)`;
  const now = performance.now();
  if (!calm && push > .35 && now - lastRing > 260) { const idle = !rings.length; lastRing = now; rings.push({ at: now, push }); if (idle) requestAnimationFrame(drawWater); }
}
addEventListener('resize', size);

/* ---- one round ---- */
let current = 0, footDown = null;   // each check gets its own number, so a stopped one can't carry on
let listening = !config;            // step detection only runs while the promise behind it stands
async function round(id, task, hint, line, sway) {
  $('task').textContent = task; $('hint').textContent = hint; $('clock').textContent = '';
  await say(line);
  if (id !== current) return null;
  for (let i = 3; i; i--) { $('clock').textContent = i; beep(440, .1); await wait(FAST ? .05 : 1); if (id !== current) return null; }
  beep(880, .35);
  $('stepped').hidden = false;
  simSway = sway;
  const start = performance.now() / 1000, total = SETTLE + MEASURE, samples = [];
  const watch = footWatch();
  let peak = 0, tick, endedBy = 'time';
  const end = await new Promise(done => {
    footDown = () => { endedBy = 'button'; done(performance.now() / 1000 - start); };
    tick = setInterval(() => {
      const t = performance.now() / 1000 - start;
      $('clock').textContent = Math.max(0, Math.ceil(total - t));
      if (t >= total) done(total);
    }, 100);
    onSample = s => {
      const p = { t: s.now - start, x: s.x, y: s.y, z: s.z }; samples.push(p);
      const { slow, off, hit } = watch(p), g = Math.hypot(slow.x, slow.y, slow.z);
      // iPhone and Android report gravity with opposite signs; slow.y tells which, so the bird leans the way the person does
      lean(-(p.x - slow.x) * Math.sign(slow.y) / g * 57.3, off / g * 57.3);
      if (p.t > SETTLE) peak = Math.max(peak, off);
      if (hit && listening) { endedBy = 'jolt'; done(p.t); }
    };
  });
  clearInterval(tick);
  if (id !== current) return null;
  onSample = null; footDown = null; $('stepped').hidden = true; $('clock').textContent = ''; lean(0, 0);
  beep(520, .3);
  return { ...scoreRound(samples, end), peak, samples, endedBy };
}

let outcome = null;
async function check() {
  const id = ++current; show('run');
  let lock; try { lock = await navigator.wakeLock?.request('screen'); } catch { /* the check still works */ }
  const from = STARTS[Math.floor(Math.random() * STARTS.length)];
  if (id !== current) { lock?.release(); return; }
  $('task').textContent = 'Phone flat on your chest'; $('hint').textContent = 'Both hands, screen facing out.'; $('clock').textContent = '';
  await say('setup');
  const number = String(Math.floor(1000 + Math.random() * 9000));
  $('number').textContent = `Check ${number}`;   // stays on screen, so a video of the check can be matched to its recording
  const plan = [['Count up from 1, out loud', 'Lift one foot at the long beep.', 'round1', 1], [`${from}, take away 7, keep going`, 'Out loud. Same leg.', `round2-${from}`, 1.7], ['Count up from 1 again', 'Out loud. Same leg.', 'round3', 1.05]];
  const rounds = [];
  for (const [i, p] of plan.entries()) {
    const r = id === current && await round(id, ...p);
    if (!r) { lock?.release(); return; }
    rounds.push(r);
    if (i < 2) { $('task').textContent = 'Foot down'; $('hint').textContent = 'Rest for a moment.'; await say(r.held < SETTLE + MEASURE - .2 ? 'stepped' : 'rest'); await wait(FAST ? 0 : 2); }
  }
  stopSensor(); lock?.release();
  outcome = { at: Date.now(), from, number, rounds, ...compare(...rounds) };
  drawResult(); show('result'); say('finish');
}

/* ---- result ---- */
const pct = v => `${Math.round(Math.abs(v) * 100)}%`, sec = v => `${Math.round(v)} seconds`;
const label = o => ({ more: `${pct(o.change ?? 0)} more sway`, less: `${pct(o.change ?? 0)} less sway`, unclear: 'No clear difference', stepped: `Stepped at ${Math.round(o.mathsHeld)} s` })[o.kind];

function print(trace, scale) {
  if (!trace.length) return '<svg viewBox="-50 -50 100 100" aria-hidden="true"><circle r="4" fill="currentColor"/></svg>';
  const n = 90, pts = Array.from({ length: n }, (_, i) => {
    const part = trace.slice(Math.floor(i * trace.length / n), Math.floor((i + 1) * trace.length / n) || 1);
    const v = part.reduce((a, b) => a + b, 0) / (part.length || 1), r = 14 + Math.min(34, v * scale), a = i / n * 2 * Math.PI;
    return `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
  });
  return `<svg viewBox="-50 -50 100 100" aria-hidden="true"><path d="M${pts.join('L')}Z"/></svg>`;
}

function drawResult() {
  const o = outcome;
  $('verdict').textContent = {
    more: `You swayed ${pct(o.change ?? 0)} more during maths`, less: `You swayed ${pct(o.change ?? 0)} less during maths`,
    unclear: 'No clear difference today', stepped: `Your foot came down after ${sec(o.mathsHeld)} of maths`, unscored: 'Not enough steady time to compare',
  }[o.kind];
  $('explain').textContent = {
    more: `A change under ${pct(o.noise ?? 0)} would be your ordinary noise today. This is bigger.`,
    less: `Some people get steadier when their mind is elsewhere. If your foot touched the floor, go again, because two feet are steadier than one.`,
    unclear: `Maths changed your sway by ${pct(o.change ?? 0)}, which is within your ordinary noise of ${pct(o.noise ?? 0)} today.`,
    stepped: `When you were only counting, you held for ${sec(o.quietHeld)}.`,
    unscored: o.rounds.some(r => r.sway === null && r.held > SETTLE + MEASURE - 1) ? 'The phone sent too little movement data. Close other apps and go again.' : 'At least one round ended early. Rest, stay near the wall and go again.',
  }[o.kind];
  const top = Math.max(...o.rounds.flatMap(r => r.trace), .5), names = ROUNDS;
  $('prints').innerHTML = o.rounds.map((r, i) => `<figure class="${i === 1 ? 'maths' : ''}">${print(r.trace, 34 / top)}<figcaption><strong>${r.sway === null ? '' : r.sway.toFixed(1) + '°'}</strong>${names[i]}${r.sway === null ? `, held ${Math.round(r.held)} s` : ''}</figcaption></figure>`).join('');
  $('answers').textContent = `Check your maths: ${[o.from, ...sevens(o.from)].join(', ')}.`;
  $('save').hidden = o.kind === 'unscored';
  $('missed').hidden = !config || !listening || !o.rounds.some(r => r.endedBy === 'time');
  if (query.has('debug')) console.log(JSON.stringify(o.rounds.map(r => ({ held: r.held, sway: r.sway, peak: r.peak, endedBy: r.endedBy }))));
}

const KEY = SIM ? 'wobble-sim' : 'wobble';
const load = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a : []; } catch { return []; } };
function drawRecord() {
  const all = load(); $('record').hidden = !all.length;
  $('record').innerHTML = all.length ? `<h2>Your record</h2><table>${all.slice(-7).reverse().map(o => `<tr><td>${new Date(o.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td><td>${label(o)}</td></tr>`).join('')}</table>` : '';
}

/* ---- buttons ---- */
$('begin').onclick = () => { $('problem').hidden = true; show('safety'); askPromise(); };
$('why').onclick = () => show('about');
for (const b of document.querySelectorAll('[data-to]')) b.onclick = () => { hush(); home(); };
$('ready').onclick = async () => {
  const words = $('ready').textContent; $('ready').textContent = 'Checking the sensor';
  $('ready').disabled = true; $('problem').hidden = true;
  try { const sound = unlock(); await Promise.all([startSensor(), askPromise()]); await sound; } catch (e) { stopSensor(); $('problem').textContent = e.message; $('problem').hidden = false; return; }
  finally { $('ready').disabled = false; $('ready').textContent = words; }
  if (document.body.dataset.screen === 'safety') check(); else stopSensor();
};
async function askPromise() {
  if (!config) return;
  const stands = await standing(); listening = stands === true;
  $('ears').hidden = false;
  $('ears').innerHTML = {
    true: 'Wobble listens for your foot touching the floor. If it misses one, it owes you money. <a href="court.html">The promise</a>',
    false: '<strong>Step detection is switched off.</strong> Its promise no longer stands, so tap the button yourself when your foot comes down. <a href="court.html">What happened</a>',
    null: '<strong>Step detection is off</strong> because Wobble could not check its promise. Tap the button yourself when your foot comes down.',
  }[stands];
}
function halt() { current++; hush(); footDown?.(); footDown = onSample = null; $('stepped').hidden = true; stopSensor(); lean(0, 0); }
// Hands wrap round the phone during a round. Only a short, deliberate tap counts, not a resting finger.
let pressed = 0;
$('run').addEventListener('pointerdown', () => { pressed = performance.now(); });
const tap = act => e => { if (e.detail === 0 || performance.now() - pressed < 600) act(); };
$('stepped').onclick = tap(() => footDown?.());
$('stop').onclick = tap(() => { halt(); home(); });
addEventListener('popstate', () => { halt(); show('home'); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden || document.body.dataset.screen !== 'run') return;
  halt(); show('safety');
  $('problem').textContent = 'The check stopped because Wobble left the screen. Start again when you are ready.'; $('problem').hidden = false;
});
$('again').onclick = () => { hush(); show('safety'); };
$('missed').onclick = async () => { hush(); const { fill } = await import('./report.js'); fill(outcome, SIM); show('report'); };
$('save').onclick = () => {
  const { at, kind, change, noise, base, quietHeld, mathsHeld } = outcome;
  try { localStorage.setItem(KEY, JSON.stringify([...load(), { at, kind, change, noise, base, quietHeld, mathsHeld }])); }
  catch { $('explain').textContent = 'This browser is not letting Wobble save. Private mode does that.'; return; }
  hush(); home();
};

drawRecord(); size();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { type: 'module' }).catch(() => {});
