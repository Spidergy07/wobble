// "My foot came down and Wobble missed it." Shows the round, takes the mark and the consent, and files the report.
import { SETTLE, MEASURE, pack } from './core.js';
import { config } from './chain.js';
import { chart } from './chart.js';
import { ROUNDS } from './review.js';
import { open, pocket, hash, money, eventIn, ring } from './ledger.js';

const $ = id => document.getElementById(id);
const LABEL = 'Send the report';

export function fill(outcome, simulated) {
  const full = outcome.rounds.map(r => r.endedBy === 'time');
  let picked = full[1] ? 1 : full.indexOf(true), promise = null;
  $('which').innerHTML = '<legend>Which round</legend>' + ROUNDS.map((name, i) => `<label><input type="radio" name="round" value="${i}" ${i === picked ? 'checked' : ''} ${full[i] ? '' : 'disabled'}> ${name}</label>`).join('');
  const mark = $('mark'); mark.min = SETTLE + .1; mark.max = SETTLE + MEASURE - .1; mark.value = 9;
  const draw = () => { $('second').textContent = `${(+mark.value).toFixed(1)} s`; $('chart').innerHTML = chart(outcome.rounds[picked].samples, +mark.value); };
  mark.oninput = draw; $('which').onchange = e => { picked = +e.target.value; draw(); };
  $('agree').checked = false; $('trouble').hidden = true; $('terms').textContent = ''; draw();

  const chain = open(config, pocket()), button = $('file');
  const terms = async () => {
    promise = await chain.ask('promises', [BigInt(config.promise)]);
    $('terms').textContent = `If you are right, Wobble pays you ${money(promise.bounty)}. You put down ${money(promise.stake)}. You lose it only if Wobble says no and no court sides with you.${config.practice ? ' This is a practice run: the money is supplied, and a stand-in plays the court.' : ''}`;
  };
  terms().catch(() => {});
  const busy = text => { button.disabled = !!text; button.textContent = text || LABEL; };
  const stop = text => { busy(); $('trouble').textContent = text; $('trouble').hidden = false; $('trouble').scrollIntoView({ block: 'nearest' }); };
  busy();

  button.onclick = async () => {
    $('trouble').hidden = true;
    if (!$('agree').checked) { $('agree').focus(); return stop('Tick the box first. Without your recording there is nothing to check.'); }
    try {
      busy('Reaching the contract');
      if (!promise) await terms();
      const me = chain.account.address;
      if (config.practice) await ring({ drip: me });
      if (await chain.read.getBalance({ address: me }) <= promise.stake) return stop(`This phone's Wobble wallet is empty. Put at least ${money(promise.stake * 2n)} on Gnosis into ${me}, then try again.`);
      busy('Filing your report');
      const bytes = pack(outcome.rounds[picked].samples);
      const evidence = JSON.stringify({ round: ROUNDS[picked], mark: +(+mark.value).toFixed(1), check: outcome.number, taken: new Date(outcome.at).toISOString(), ...(simulated && { simulated }),
        recording: btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')) });
      const { reportID } = eventIn(await chain.send('report', [BigInt(config.promise), hash(bytes), evidence], promise.stake), 'Reported');
      ring({}).catch(() => {});    // wakes the agent. If it never answers, silence counts as admitting
      location.href = `court.html#report-${reportID}`;
    } catch (e) {
      const said = String(e.shortMessage ?? e.message);
      stop(/Already reported/.test(said) ? 'This recording was already reported.'
        : /Promise ended/.test(said) ? 'The promise has ended, so Wobble takes no more reports on it.'
        : /fully reserved/.test(said) ? 'The whole bond is held for reports that are still open. Try again later.'
        : 'The report may not have gone through. Look at the promise page before you send it again.');
    }
  };
}
