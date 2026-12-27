// Play every side of the promise: pick a wallet, skip time, press what that wallet may press.
import { start, act, skip, live, xdai, NAMES, CHOICES, FEE, BOUNTY, STAKE, NEED, HOUR } from './play-rules.js';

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
let s = start(), me = 'ann';

function go(next) {
  const trouble = $('problem'); trouble.hidden = true; trouble.textContent = '';
  try { s = next(); draw(); } catch (e) { trouble.textContent = `The contract refuses: ${e.message}.`; trouble.hidden = false; trouble.scrollIntoView({ block: 'nearest' }); }
}
const move = (label, name, args = [], className = 'go') => el('button', { className, onclick: () => go(() => act(s, me, name, ...args)) }, label);
const as = who => el('button', { className: 'text', onclick: () => go(() => { me = who; return s; }) }, `Act as ${NAMES[who]}`);
const said = (who, ...what) => el('div', { className: 'said' }, el('h4', {}, who), ...what);

function article(r) {
  const late = s.now > r.deadline, mine = me === r.reporter, person = NAMES[r.reporter], buttons = [];
  const box = el('article', {}, el('h3', {}, `${person} reports recording ${r.recording}`), el('p', {}, RECORDINGS[r.recording]));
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
  if (r.status === 'court' || Object.keys(r.votes).length) {
    const cast = Object.entries(r.votes);
    box.append(said('Three jurors', el('p', {}, "Did the raised foot touch the floor between second 3 and second 15, while Wobble recorded no step?"), ...cast.map(([j, c]) => el('p', {}, `${NAMES[j]}: ${CHOICES[c]}`))));
    if (r.status === 'court') {
      if (me.startsWith('juror') && !(me in r.votes)) buttons.push(...[1, 2, 0].map(c => move(CHOICES[c], 'vote', [r.id, c], c ? 'go' : 'text')));
      else buttons.push(as(PEOPLE.find(j => j.startsWith('juror') && !(j in r.votes))));
    }
  }
  if (r.status === 'closed') box.append(said('Closed', el('p', {}, END[r.end])));
  if (buttons.length) box.append(el('div', { className: 'votes' }, ...buttons));
  return box;
}

function draw() {
  const p = s.promise, on = live(s), rows = pairs => pairs.map(([k, v, now]) => el('div', { className: now ? 'now' : '' }, el('dt', {}, k), el('dd', {}, v)));
  $('who').value = me; $('clock').textContent = when(s.now).replace('day', 'Day');
  $('state').textContent = on ? 'The promise stands. Step detection is on.' : p.struck ? 'The court found that Wobble missed a step. Step detection is off for everyone.' : p.retiredAt !== null ? 'Wobble withdrew the promise. Step detection is off.' : 'The bond no longer covers a mistake and its court fee. Step detection is off until Wobble tops it up.';
  $('state').classList.toggle('off', !on);
  $('reports').replaceChildren(...[...s.reports].reverse().map(article));
  $('bond').replaceChildren(...rows([['Locked by Wobble', xdai(p.bond)], ['Reserved for open reports', xdai(p.locked)]]));
  $('wallets').replaceChildren(...rows([...PEOPLE.slice(0, 3), 'court'].map(w => [NAMES[w], xdai(s.wallets[w]), w === me])));
  $('log').replaceChildren(...s.log.map(l => el('li', {}, `${when(l.at).replace('day', 'Day')}: ${NAMES[l.who]} ${l.words}.`)));
  $('log').hidden = !s.log.length;

  const moves = [];
  if (me === 'ann' || me === 'ben') moves.push(...Object.entries(RECORDINGS).map(([k, what]) => el('div', { className: 'said' }, move(`Report recording ${k}`, 'report', [k], s.reports.length ? 'text' : k === 'A' ? 'go' : 'text'), el('p', { className: 'small' }, what))), el('p', { className: 'small' }, `A report costs a ${xdai(STAKE)} stake, returned unless it fails. Send the same recording twice to see it refused.`));
  if (me === 'agent') moves.push(move(`Add ${xdai(NEED)} to the bond`, 'topUp', [], on ? 'text' : 'go'), move('Withdraw the promise', 'retire', [], 'text'), move('Take back the unreserved bond', 'withdrawBond', [], 'text'));
  if (me.startsWith('juror') && !s.reports.some(r => r.status === 'court')) moves.push(el('p', {}, 'Jurors only act once a rejected report reaches the court.'));
  $('can').textContent = `What ${NAMES[me]} can do`; $('can').hidden = !moves.length; $('moves').replaceChildren(...moves);
}

$('who').append(...PEOPLE.map(w => el('option', { value: w }, ROLE[w] ?? NAMES[w])));
$('who').onchange = e => go(() => { me = e.target.value; return s; });
for (const b of document.querySelectorAll('[data-skip]')) b.onclick = () => go(() => skip(s, Number(b.dataset.skip)));
$('again').onclick = () => { me = 'ann'; go(start); scrollTo(0, 0); };
draw();
