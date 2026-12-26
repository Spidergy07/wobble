// Wobble's agent. It holds the bond, reads every new report and answers it on its own. Used by api/agent.js and the tests.
import { open, courtAbi, hash } from './ledger.js';
import { review, bytesOf } from './review.js';
import { parseEther, isAddress } from './vendor/viem.js';

const DRIP = parseEther('0.004'), KEEP = parseEther('0.05');   // a drip covers one practice report and its court fee
const DAILY = 3, DAY = 86400;   // recordings can be faked, so on real money only this many a day are paid on a recording alone

export async function agent(config, key, ask) {
  const chain = open(config, key), { read, account, send } = chain;

  if (ask.drip !== undefined) {   // practice only: lets a phone with no money try the whole path
    if (!config.practice || !isAddress(ask.drip)) throw Error('No');
    const [theirs, ours] = await Promise.all([read.getBalance({ address: ask.drip }), read.getBalance({ address: account.address })]);
    if (theirs >= DRIP * 5n / 8n) return { sent: false };
    if (ours < KEEP) throw Error('The practice money has run out.');
    await chain.give(ask.drip, DRIP);
    return { sent: true };
  }

  if (ask.rule !== undefined) {   // practice only: the visitor plays the juror
    const [dispute, ruling] = ask.rule;
    if (!config.practice || !Number.isInteger(dispute) || dispute < 0 || ![0, 1, 2].includes(ruling)) throw Error('No');
    await send('giveRuling', [BigInt(dispute), BigInt(ruling)], 0n, { address: await chain.ask('COURT'), abi: courtAbi });
    return { ruled: true };
  }

  const answered = [], { reports, promise } = await chain.file(), first = r => r.evidence.find(e => e.party === r.reporter)?.text ?? '';
  let paid = reports.filter(r => r.status === 'closed' && !r.dispute && r.deadline > Date.now() / 1000 - DAY && r.paid.some(p => p.to === r.reporter)).length;
  for (const r of reports.filter(r => r.status === 'open').reverse()) try {
    const said = first(r);
    let { admit, reason } = review(said, hash(bytesOf(said)) === r.recording, config.practice, reports.filter(o => o.id < r.id).map(o => bytesOf(first(o))));
    if (admit && !config.practice && paid >= DAILY) [admit, reason] = [false, `Wobble has paid ${DAILY} reports today on a recording alone. This one may be right too, but it needs a video and the jurors.`];
    if (admit) {
      await send('submitEvidence', [r.id, reason]); await send('admit', [r.id]); paid++;
      // Put the money back behind the promise, so an honest yes doesn't switch the feature off
      if (await read.getBalance({ address: account.address }) > promise.bounty + KEEP) await send('topUp', [BigInt(config.promise)], promise.bounty);
    } else await send('reject', [r.id, reason]);
    answered.push({ report: Number(r.id), admit, reason });
  } catch (e) { console.error(`report ${r.id}`, e.shortMessage ?? e); }   // one bad report must not keep the others waiting
  return { answered };
}
