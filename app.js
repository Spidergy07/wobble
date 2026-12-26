import { SETTLE, MEASURE, STEP_JOLT, scoreRound, compare, sevens } from './core.js';
import { STARTS } from './lines.js';
import { unlock, say, hush, beep } from './voice.js';

const $ = id => document.getElementById(id);
const wait = s => new Promise(r => setTimeout(r, s * 1000));
const query = new URLSearchParams(location.search);
const SIM = query.has('sim'), FAST = SIM && query.has('fast');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
$('sim').hidden = !SIM; document.body.classList.toggle('has-sim', SIM);

function show(id) {
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== id;
  document.body.dataset.screen = id;
  if (id === 'home') drawRecord();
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
  if (typeof DeviceMotionEvent === 'undefined') throw Error('This device has no motion sensor. Open Wobble on your phone.');
  if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission() !== 'granted')
    throw Error('Wobble needs motion access to feel you sway. Close this tab, open it again, and tap Allow.');
  lastSample = null;
  addEventListener('devicemotion', motion);
  await wait(1.2);
  if (!lastSample) throw Error('No movement data is arriving. Open Wobble on a phone, in Safari or Chrome.');
}
function stopSensor() { removeEventListener('devicemotion', motion); clearInterval(startSensor.timer); startSensor.timer = null; }

/* ---- pond: the bird leans with you, and leaning makes ripples ---- */
const water = $('water'), pen = water.getContext('2d'); let rings = [], lastRing = 0;
function size() { const d = Math.min(devicePixelRatio, 2); water.width = innerWidth * d; water.height = innerHeight * d; pen.setTransform(d, 0, 0, d, 0, 0); drawWater(); }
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
  $('lean').style.transform = `rotate(${Math.max(-24, Math.min(24, deg * (calm ? 1 : 4)))}deg)`;
  const now = performance.now();
  if (!calm && push > .35 && now - lastRing > 260) { const idle = !rings.length; lastRing = now; rings.push({ at: now, push }); if (idle) requestAnimationFrame(drawWater); }
}
addEventListener('resize', size);

/* ---- one round ---- */
let current = 0, footDown = null;   // each check gets its own number, so a stopped one can't carry on
async function round(id, task, hint, line, sway) {
  $('task').textContent = task; $('hint').textContent = hint; $('clock').textContent = '';
  await say(line);
  if (id !== current) return null;
  for (let i = 3; i; i--) { $('clock').textContent = i; beep(440, .1); await wait(FAST ? .05 : 1); if (id !== current) return null; }
  beep(880, .35);
  $('stepped').hidden = false;
  simSway = sway;
  const start = performance.now() / 1000, total = SETTLE + MEASURE, samples = [];
  let slow = null, peak = 0;
  let tick;
  const end = await new Promise(done => {
    footDown = () => done(performance.now() / 1000 - start);
    tick = setInterval(() => {
      const t = performance.now() / 1000 - start;
      $('clock').textContent = Math.max(0, Math.ceil(total - t));
      if (t >= total) done(total);
    }, 100);
    onSample = s => {
      const p = { t: s.now - start, x: s.x, y: s.y, z: s.z }; samples.push(p);
      slow = slow ? { x: slow.x + .02 * (p.x - slow.x), y: slow.y + .02 * (p.y - slow.y), z: slow.z + .02 * (p.z - slow.z) } : p;
      const g = Math.hypot(slow.x, slow.y, slow.z), off = Math.hypot(p.x - slow.x, p.y - slow.y, p.z - slow.z);
      const deg = off / g * 57.3;
      lean(Math.sign(p.x - slow.x) * deg, deg);
      if (p.t > SETTLE) { peak = Math.max(peak, off); if (off > STEP_JOLT) done(p.t); }
    };
  });
  clearInterval(tick);
  if (id !== current) return null;
  onSample = null; footDown = null; $('stepped').hidden = true; $('clock').textContent = ''; lean(0, 0);
  beep(520, .3);
  return { ...scoreRound(samples, end), peak, samples: query.has('debug') ? samples : undefined };
}

let outcome = null;
async function check() {
  const id = ++current; show('run');
  let lock; try { lock = await navigator.wakeLock?.request('screen'); } catch { /* the check still works */ }
  const from = STARTS[Math.floor(Math.random() * STARTS.length)];
  $('task').textContent = 'Phone flat on your chest'; $('hint').textContent = 'Both hands, screen facing out.'; $('clock').textContent = '';
  await say('setup');
  const plan = [['Count up from 1, out loud', 'Lift one foot at the long beep.', 'round1', 1], [`${from}, take away 7, keep going`, 'Out loud. Same leg.', `round2-${from}`, 1.7], ['Count up from 1 again', 'Out loud. Same leg.', 'round3', 1.05]];
  const rounds = [];
  for (const [i, p] of plan.entries()) {
    const r = id === current && await round(id, ...p);
    if (!r) { lock?.release(); return; }
    rounds.push(r);
    if (i < 2) { $('task').textContent = 'Foot down'; $('hint').textContent = 'Rest for a moment.'; await say(r.held < SETTLE + MEASURE - .2 ? 'stepped' : 'rest'); await wait(FAST ? 0 : 2); }
  }
  stopSensor(); lock?.release();
  outcome = { at: Date.now(), from, rounds, ...compare(...rounds) };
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
    more: `Maths made you sway ${pct(o.change ?? 0)} more`, less: `You swayed ${pct(o.change ?? 0)} less during maths`,
    unclear: 'No clear difference today', stepped: `Maths brought your foot down at ${sec(o.mathsHeld)}`, unscored: 'Not enough steady time to compare',
  }[o.kind];
  $('explain').textContent = {
    more: `A change under ${pct(o.noise ?? 0)} would be your ordinary noise today. This is bigger.`,
    less: `Some people get steadier when their mind is on something else. A change under ${pct(o.noise ?? 0)} would be your ordinary noise today. This is bigger.`,
    unclear: `Maths changed your sway by ${pct(o.change ?? 0)}, which is within your ordinary noise of ${pct(o.noise ?? 0)} today.`,
    stepped: `Counting, you held for ${sec(o.quietHeld)}.`,
    unscored: 'At least one counting round ended early. Rest, stay near the wall and go again.',
  }[o.kind];
  const top = Math.max(...o.rounds.flatMap(r => r.trace), .5), names = ['Counting', 'Maths', 'Counting again'];
  $('prints').innerHTML = o.rounds.map((r, i) => `<figure class="${i === 1 ? 'maths' : ''}">${print(r.trace, 34 / top)}<figcaption><strong>${r.sway === null ? '' : r.sway.toFixed(1) + '°'}</strong>${names[i]}${r.sway === null ? `, held ${Math.round(r.held)} s` : ''}</figcaption></figure>`).join('');
  $('answers').textContent = `Check your maths: ${[o.from, ...sevens(o.from, 7)].join(', ')}.`;
  $('save').hidden = o.kind === 'unscored';
  if (query.has('debug')) console.log(JSON.stringify(o.rounds.map(r => ({ held: r.held, sway: r.sway, peak: r.peak }))));
}

const KEY = SIM ? 'wobble-sim' : 'wobble';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
function drawRecord() {
  const all = load(); $('record').hidden = !all.length;
  $('record').innerHTML = all.length ? `<h2>Your record</h2><table>${all.slice(-7).reverse().map(o => `<tr><td>${new Date(o.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td><td>${label(o)}</td></tr>`).join('')}</table>` : '';
}

/* ---- buttons ---- */
$('begin').onclick = () => { $('problem').hidden = $('phone').hidden = true; show('safety'); };
$('why').onclick = () => show('about');
for (const b of document.querySelectorAll('[data-to]')) b.onclick = () => { hush(); show(b.dataset.to); };
$('ready').onclick = async () => {
  $('ready').disabled = true; $('problem').hidden = true;
  try { const sound = unlock(); await startSensor(); await sound; } catch (e) { $('problem').textContent = e.message; $('problem').hidden = false; $('phone').hidden = matchMedia('(pointer: coarse)').matches; $('ready').disabled = false; return; }
  $('ready').disabled = false; check();
};
$('stepped').onclick = () => footDown?.();
$('stop').onclick = () => { current++; hush(); footDown?.(); $('stepped').hidden = true; onSample = null; stopSensor(); lean(0, 0); show('home'); };
$('again').onclick = () => { hush(); show('safety'); };
$('save').onclick = () => {
  const { at, kind, change, noise, base, quietHeld, mathsHeld } = outcome;
  try { localStorage.setItem(KEY, JSON.stringify([...load(), { at, kind, change, noise, base, quietHeld, mathsHeld }])); }
  catch { $('explain').textContent = 'This browser is not letting Wobble save. Private mode does that.'; return; }
  hush(); show('home');
};

size(); drawRecord();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { type: 'module' });
