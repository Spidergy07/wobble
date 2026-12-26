// Wobble's agent. It holds the bond, reads every new report and answers it on its own. Used by api/agent.js and the tests.
import { open, courtAbi, hash } from './ledger.js';
import { review } from './review.js';
import { parseEther, isAddress } from './vendor/viem.js';

const DRIP = parseEther('0.004'), KEEP = parseEther('0.05');   // practice only: a drip covers one report and its court fee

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

  const answered = [];
  for (const r of (await chain.file()).reports.filter(r => r.status === 'open')) {
    const said = r.evidence.find(e => e.party === r.reporter)?.text ?? '';
    let same = false;
    try { same = hash(Uint8Array.from(atob(JSON.parse(said).recording), c => c.charCodeAt(0))) === r.recording; } catch { /* review says why */ }
    const { admit, reason } = review(said, same, config.practice);
    if (admit) { await send('submitEvidence', [r.id, reason]); await send('admit', [r.id]); }
    else await send('reject', [r.id, reason]);
    answered.push({ report: Number(r.id), admit, reason });
  }
  return { answered };
}
