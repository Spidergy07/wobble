// The public file on one promise: what was locked, who reported what, what the agent said and what the court decided.
import { config } from './chain.js';
import { unpack } from './core.js';
import { chart } from './chart.js';
import { egret } from './egret.js';
import { open, pocket, money, ring, chainOf } from './ledger.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const chain = config && open(config, pocket()), me = chain?.account.address;
const explorer = config && chainOf(config.chain).blockExplorers?.default.url;
const receipt = (tx, words) => explorer ? el('a', { href: `${explorer}/tx/${tx}` }, words) : words;
const RULED = ['The jurors did not decide. The person gets their stake back, and the promise stands.', 'The court sided with the person. Step detection is now off for everyone.', 'The court sided with Wobble. It keeps the stake, and the promise stands.'];

// Words written by strangers: shown as text, with https links and Kleros files made clickable.
const prose = text => el('p', {}, ...text.slice(0, 2000).split(/(https:\/\/[^\s<>"]+|\/ipfs\/[\w/.-]+)/).map((part, i) => i % 2 ? el('a', { href: part[0] === '/' ? `https://cdn.kleros.link${part}` : part, rel: 'nofollow noopener' }, part) : part));
const said = (who, ...what) => el('div', { className: 'said' }, el('h4', {}, who), ...what);

function action(label, run, className = 'go') {
  const b = el('button', { className }, label);
  b.onclick = async () => {
    const box = b.closest('article'), trouble = box.querySelector('.problem'), all = box.querySelectorAll('button');
    trouble.hidden = true; all.forEach(x => { x.disabled = true; }); b.textContent = 'One moment';
    try { await run(); await draw(); }
    catch (e) { trouble.textContent = e.shortMessage ? 'That did not go through. Check your connection and try again.' : e.message; trouble.hidden = false; }
    finally { all.forEach(x => { x.disabled = false; }); b.textContent = label; }
  };
  return b;
}

function article(r, { promise, fee }) {
  const mine = r.reporter === me, late = Date.now() / 1000 > r.deadline, first = r.evidence.find(e => e.party === r.reporter), ruling = r.dispute?.ruling;
  let told = {}, samples = [];
  try { told = JSON.parse(first.text) ?? {}; samples = unpack(Uint8Array.from(atob(told.recording), c => c.charCodeAt(0))); } catch { /* shown as unreadable */ }
  const readable = samples.length > 1 && Number.isFinite(told.mark), taken = new Date(told.taken);
  const box = el('article', { id: `report-${r.id}` }, el('h3', {}, readable ? `Report ${r.id}: foot down at ${told.mark.toFixed(1)} s` : `Report ${r.id}: the recording can't be read`));
  if (readable) box.append(el('div', { className: 'chart', innerHTML: chart(samples, told.mark) }));   // chart() only ever prints numbers
  box.append(el('p', { className: 'small' }, [told.round && `${String(told.round).slice(0, 20)} round`, told.check && `check ${String(told.check).slice(0, 6)}`, !isNaN(taken) && taken.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }), told.simulated && 'simulated sensor, not a real person'].filter(Boolean).join(', ') + '. ', receipt(r.tx, 'On the chain')));

  for (const e of r.evidence) if (e !== first) box.append(said(e.party === promise.agent ? 'Wobble' : e.party === r.reporter ? 'The person' : 'Someone else', prose(e.text)));

  if (r.status === 'open') box.append(said('Wobble', el('p', {}, late ? 'No answer in time. Silence counts as yes.' : 'Looking at the recording.')), late ? action('Collect the money', () => chain.send('admit', [r.id])) : '');
  if (r.status === 'rejected' && late) box.append(said('Closed', el('p', {}, 'The person did not go to court in time.')));
  if (r.status === 'rejected' && !late) {
    const until = new Date(r.deadline * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    if (!mine) box.append(said('Next', el('p', {}, `The person has until ${until} to take this to court.`)));
    else {
      const words = el('textarea', { id: `words-${r.id}`, rows: 3, maxLength: 1500 });
      box.append(said('You can take this to court', el('p', {}, `Until ${until}. You pay the ${money(fee)} court fee and get it back if the court sides with you.`),
        el('label', { htmlFor: words.id }, `What should the jurors look at? A link to a video that shows your foot and the number ${String(told.check ?? '').slice(0, 6)} on the screen helps most. This is public.`), words),
      action('Take it to court', async () => {
        const text = words.value.trim();
        if (config.practice) await ring({ drip: me });
        if (await chain.read.getBalance({ address: me }) <= fee) throw Error(`This phone's Wobble wallet needs ${money(fee)} on Gnosis for the court fee. Its address is ${me}`);
        await chain.send('goToCourt', [r.id], fee);
        if (text) await chain.send('submitEvidence', [r.id, text]);
      }));
    }
  }
  if (r.dispute && !ruling) {
    if (config.practice) box.append(said('You are the juror', el('p', {}, "Did the person's raised foot touch the floor between second 3 and second 15, while Wobble recorded no step? The person has to show it.")),
      el('div', { className: 'votes' }, ...[['Yes, Wobble missed it', 1], ['No, or it was not shown', 2], ["I can't decide", 0]].map(([label, n]) => action(label, () => ring({ rule: [Number(r.dispute.id), n] }), n ? 'go' : 'text'))));
    else box.append(said('The court', el('p', {}, 'Kleros jurors are deciding. ', el('a', { href: `https://court.kleros.io/cases/${r.dispute.id}` }, `Case ${r.dispute.id}`))));
  }
  if (ruling) box.append(said(config.practice ? 'The practice court' : 'The court', el('p', {}, `${RULED[Number(ruling._ruling)] ?? RULED[0]} `, receipt(ruling.tx, 'The ruling'))));
  for (const p of r.paid) if (p.to === r.reporter && p.amount > r.stake) box.append(said('Paid', el('p', {}, `${money(p.amount)} from Wobble to the person, their ${money(r.stake)} stake included. `, receipt(p.tx, 'Receipt'))));
  box.append(el('p', { className: 'problem', role: 'alert', hidden: true }));
  return box;
}

let shown = '', waits = 0, timer;
async function draw() {
  clearTimeout(timer);
  let file;
  try { file = await chain.file(); }
  catch { if (!shown) $('state').textContent = 'The chain is not answering. Trying again.'; timer = setTimeout(draw, 5000); return; }
  const { promise, live, reports } = file, now = Date.now() / 1000;
  const print = JSON.stringify([promise, live, reports, reports.map(r => now > r.deadline)], (k, v) => typeof v === 'bigint' ? `${v}` : v);
  if (print !== shown) {   // leave the page alone while nothing has changed, so half-typed words survive
    const typed = new Map([...document.querySelectorAll('textarea')].map(t => [t.id, t.value]));
    $('state').textContent = live ? 'The promise stands. Step detection is on.' : promise.struck ? 'The court found that Wobble missed a step. Step detection is off for everyone, until a new version puts up new money.' : promise.retiredAt ? 'Wobble withdrew this promise. Step detection is off.' : 'The locked money no longer covers a mistake. Step detection is off.';
    $('state').classList.toggle('off', !live);
    const need = Number(promise.bounty + file.fee), share = v => Number(v) / need;
    $('stand').innerHTML = egret(share(promise.bond), share(promise.locked), live);   // egret() only ever draws numbers
    $('stand').append(el('figcaption', {}, `${money(promise.bond)} locked on ${chainOf(config.chain).name}`)); $('stand').hidden = false;
    $('sums').replaceChildren(...[['Locked behind the promise', promise.bond], ['Paid for each miss', promise.bounty], ['You put down', promise.stake]].map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, money(v))))); $('sums').hidden = false;
    $('reports').replaceChildren(...reports.length ? reports.map(r => article(r, file)) : [el('p', {}, 'None yet. Do a check, and if Wobble misses your foot, report it from the result screen.')]);
    for (const t of document.querySelectorAll('textarea')) t.value = typed.get(t.id) ?? '';
    if (!shown && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    shown = print;
  }
  waits = reports.some(r => r.status === 'open') ? waits + 1 : 0;
  if (waits && waits % 5 === 0) ring({}).catch(() => {});   // about 20 seconds without an answer: whoever is looking wakes the agent again
  timer = setTimeout(draw, reports.some(r => r.status !== 'closed') ? 4000 : 20000);
}

if (config) { $('practice').hidden = !config.practice; document.body.classList.toggle('has-sim', config.practice); draw(); }
else { $('state').textContent = 'No promise has been put up yet, so there is nothing to report against.'; }
