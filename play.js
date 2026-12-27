// Play every side of the promise: pick a wallet, skip time, press what that wallet may press.
import { start, act, skip, live, xdai, NAMES, CHOICES, FEE, BOUNTY, STAKE, NEED, HOUR } from './play-rules.js';
import { egret } from './egret.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const PEOPLE = ['ann', 'ben', 'agent', 'juror1', 'juror2', 'juror3'];
const ROLE = { ann: 'Ann, whose foot came down', ben: 'Ben, another user', agent: "Wobble's agent" };
const RECORDINGS = { A: 'Foot down at 8.2 s. The video shows it touch the floor.', B: 'Foot down at 11.4 s. No video, only the word of the person.', C: 'Foot down at 5.0 s. The video cuts off before that.' };
const END = {
  admitted: 'Wobble admitted it and paid.', silence: 'Wobble never answered, so it paid.', dropped: 'Wobble said no and nobody went to court in time. Wobble keeps the stake.',
  lost: 'The court sided with the person. The bond paid the bounty, the stake and the court fee back, and step detection is off for everyone.',
  won: 'The court sided with Wobble. It keeps the stake, and the promise stands.', undecided: 'The jurors did not decide. The person gets the stake back but not the court fee, and the promise stands.',
};
const when = t => { const m = 9 * 60 + t; return `day ${1 + Math.floor(m / 1440)}, ${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
let s = start(), me = 'ann', before = s.wallets;

function go(next) {
  const trouble = $('problem'), old = s; trouble.hidden = true; trouble.textContent = '';
  try { s = next(); if (s.log !== old.log) before = s.log.length ? old.wallets : s.wallets; draw(); }
  catch (e) { trouble.textContent = `The contract refuses: ${e.message}.`; trouble.hidden = false; trouble.scrollIntoView({ block: 'nearest' }); }
}
const move = (label, name, args = [], className = 'go') => el('button', { className, onclick: () => go(() => act(s, me, name, ...args)) }, label);
const as = who => el('button', { className: 'text', onclick: () => go(() => { me = who; return s; }) }, `Act as ${NAMES[who]}`);
const STEPS = ['Report', 'Wobble answers', 'Kleros votes', 'Settled'], AT = { open: 1, rejected: 2, court: 2, closed: 3 };
const steps = r => el('ol', { className: 'steps' }, ...STEPS.map((name, i) => {
  const skipped = r.status === 'closed' && i === 2 && !Object.keys(r.votes).length, li = el('li', { className: i < AT[r.status] && !skipped ? 'done' : '' }, skipped ? 'No court' : name);
  if (i === AT[r.status]) li.setAttribute('aria-current', 'step'); return li;
}));

// The drawings. Nothing from outside goes into them, only numbers and fixed words.
const FACE = { juror1: 'skin2', juror2: 'skin1', juror3: 'skin3' };
const VOTE = [['', '?'], ['yes', 'Yes'], ['', 'No']];
function figure(w, vote) {
  if (w === 'ann') return `<svg viewBox="0 0 90 130" aria-hidden="true"><path class="limb" d="M42 80V126M50 80L66 98L46 106M36 46L14 34M56 46L78 36"/><path class="white" d="M32 40Q46 32 60 40L62 84H30Z"/><circle class="robe" cx="58" cy="8" r="7"/><circle class="robe" cx="46" cy="18" r="16"/><circle class="skin1" cx="43" cy="21" r="12"/></svg>`;
  if (w === 'ben') return `<svg viewBox="0 0 90 130" aria-hidden="true"><path class="limb" d="M38 80V126M52 80V126M34 46L24 74M58 46L68 74"/><path class="white" d="M30 40Q45 32 60 40L62 84H28Z"/><circle class="skin2" cx="45" cy="20" r="14"/><path class="beak" d="M30 17A15 15 0 0 1 60 17ZL20 18Z"/></svg>`;
  if (w === 'agent') return egret(s.promise.bond / NEED, s.promise.locked / NEED, live(s));
  const paddle = vote === undefined ? '' : `<g class="paddle ${VOTE[vote][0]}"><path d="M74 78V36"/><rect x="50" y="4" width="48" height="32" rx="7"/><text x="74" y="27">${VOTE[vote][1]}</text></g>`;
  return `<svg viewBox="0 0 90 130" aria-hidden="true"><path class="robe" d="M12 130V88Q12 62 42 62T72 88V130Z"/><path class="white" d="M34 62H50L42 82Z"/><circle class="${FACE[w]}" cx="42" cy="44" r="15"/>${paddle}</svg>`;
}
function scene() {
  const trial = s.reports.find(r => r.status === 'court') ?? s.reports.findLast(r => Object.keys(r.votes).length);
  const held = document.activeElement?.dataset?.who;
  $('scene').replaceChildren(...PEOPLE.map(w => {
    const juror = w.startsWith('juror'), diff = s.wallets[w] - before[w];
    const b = el('button', { className: `who ${w}`, innerHTML: figure(w, trial?.votes[w]) }, el('span', { className: 'name' }, NAMES[w]),
      el('span', { className: 'sum' }, juror ? (trial && w in trial.votes ? 'voted' : trial?.status === 'court' ? 'to vote' : 'waiting') : xdai(s.wallets[w]), diff && !juror ? el('span', { className: `change ${diff < 0 ? 'down' : ''}` }, `${diff > 0 ? '+' : '-'}${(Math.abs(diff) / 100).toFixed(2)}`) : null),
      w === 'agent' ? el('span', { className: 'sum' }, `Bond ${xdai(s.promise.bond)}${s.promise.locked ? `, ${xdai(s.promise.locked)} reserved` : ''}`) : null);
    b.dataset.who = w; b.setAttribute('aria-pressed', w === me); b.onclick = () => go(() => { me = w; return s; });
    return b;
  }));
  if (held) $('scene').querySelector(`[data-who=${held}]`).focus();
}
const said = (who, ...what) => el('div', { className: 'said' }, el('h4', {}, who), ...what);

function article(r) {
  const late = s.now > r.deadline, mine = me === r.reporter, person = NAMES[r.reporter], buttons = [];
  const box = el('article', {}, el('h3', {}, `${person} reports recording ${r.recording}`), steps(r), el('p', {}, RECORDINGS[r.recording]));
  if (r.status === 'open') {
    box.append(said(late ? 'No answer in time' : `Wobble has until ${when(r.deadline)}`, el('p', {}, late ? `Silence counts as yes, so anyone can close this and ${person} is paid.` : `Yes pays ${person} ${xdai(BOUNTY)} and the stake back. Silence counts as yes.`)));
    if (me === 'agent') buttons.push(move('Yes, we missed it', 'admit', [r.id]), move('No, we did not', 'reject', [r.id], 'text'));
    else if (late) buttons.push(move('Close it and pay out', 'admit', [r.id]));
    else buttons.push(as('agent'));
  }
  if (r.status === 'rejected') {
    box.append(said('Wobble said no', el('p', {}, late ? 'The time to go to court has passed. Anyone can close this.' : `${person} has until ${when(r.deadline)} to take it to Kleros. The court fee is ${xdai(FEE)}, and the bond pays it back if the court agrees.`)));
    if (late) buttons.push(move('Close it', 'closeRejected', [r.id]));
    else if (mine) buttons.push(move('Take it to Kleros', 'goToCourt', [r.id])); else buttons.push(as(r.reporter));
  }
  if (r.status === 'court') {
    box.append(said('Three jurors', el('p', {}, 'Did the raised foot touch the floor between second 3 and second 15, while Wobble recorded no step?')));
    if (me.startsWith('juror') && !(me in r.votes)) buttons.push(...[1, 2, 0].map(c => move(CHOICES[c], 'vote', [r.id, c], c ? 'go' : 'text')));
    else buttons.push(as(PEOPLE.find(j => j.startsWith('juror') && !(j in r.votes))));
  }
  if (r.status === 'closed') box.append(said('Closed', el('p', {}, END[r.end])));
  if (buttons.length) box.append(el('div', { className: 'votes row' }, ...buttons));
  return box;
}

function draw() {
  const p = s.promise, on = live(s), busy = s.reports.some(r => r.status !== 'closed');
  $('who').value = me; $('clock').textContent = when(s.now).replace('day', 'Day');
  $('state').textContent = on ? 'The promise stands. Step detection is on.' : p.struck ? 'Wobble lost in court. Step detection is off for everyone.' : p.retiredAt !== null ? 'Wobble withdrew the promise. Step detection is off.' : 'The bond is too small. Step detection is off until Wobble tops it up.';
  $('state').classList.toggle('off', !on);
  scene();
  $('reports').replaceChildren(...[...s.reports].reverse().map(article));
  $('log').replaceChildren(...s.log.length ? s.log.map(l => el('li', {}, `${when(l.at).replace('day', 'Day')}: ${NAMES[l.who]} ${l.words}.`)) : [el('li', {}, "Ann's raised foot came down at 8.2 s and Wobble missed it.")]);

  const moves = [];
  if (me === 'ann' || me === 'ben') moves.push(...Object.entries(RECORDINGS).map(([k, what]) => el('div', { className: 'said' }, move(`Report recording ${k}`, 'report', [k], s.reports.length ? 'text' : k === 'A' ? 'go' : 'text'), el('p', { className: 'small' }, what))), el('p', { className: 'small' }, `A report costs a ${xdai(STAKE)} stake, returned unless it fails. Send the same recording twice to see it refused.`));
  if (me === 'agent') moves.push(move(`Add ${xdai(NEED)} to the bond`, 'topUp', [], on ? 'text' : 'go'), move('Withdraw the promise', 'retire', [], 'text'), move('Take back the unreserved bond', 'withdrawBond', [], 'text'));
  if (me.startsWith('juror') && !s.reports.some(r => r.status === 'court')) moves.push(el('p', {}, 'Jurors only act once a rejected report reaches the court.'));
  $('can').textContent = busy ? `Other things ${NAMES[me]} can do` : `What ${NAMES[me]} can do`; $('more').hidden = !moves.length;
  $('more').open = !busy; $('more').classList.toggle('idle', !busy); $('moves').replaceChildren(...moves);
}

$('who').append(...PEOPLE.map(w => el('option', { value: w }, ROLE[w] ?? NAMES[w])));
$('who').onchange = e => go(() => { me = e.target.value; return s; });
for (const b of document.querySelectorAll('[data-skip]')) b.onclick = () => go(() => skip(s, Number(b.dataset.skip)));
$('again').onclick = () => { me = 'ann'; go(start); scrollTo(0, 0); };
draw();
