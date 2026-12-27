// The rules of court/src/OwnUp.sol, replayed in the browser with play money. Same order, same refusals. Hundredths of an xDAI, minutes.
export const FEE = 225, BOUNTY = 20, STAKE = 5, HOUR = 60, NEED = BOUNTY + FEE;
const JURORS = ['juror1', 'juror2', 'juror3'];
export const start = () => ({
  now: 0, wallets: { ann: 500, ben: 500, agent: 1000, juror1: 0, juror2: 0, juror3: 0, court: 0 },
  promise: { bond: NEED, locked: 0, struck: false, retiredAt: null }, reports: [], seen: [], log: [],
});
export const live = ({ promise: p }) => !p.struck && p.retiredAt === null && p.bond >= NEED;
export const total = s => s.promise.bond + s.reports.reduce((sum, r) => sum + (r.status === 'closed' ? 0 : r.stake), 0) + Object.values(s.wallets).reduce((a, b) => a + b, 0);

const must = (ok, why) => { if (!ok) throw Error(why); };
const pay = (s, who, amount) => { must(s.wallets[who] >= amount, 'Not enough money in this wallet'); s.wallets[who] -= amount; };
const close = (s, r, end) => { r.status = 'closed'; r.end = end; s.promise.locked -= NEED; };

const RULES = {
  topUp(s, who) { const p = s.promise; must(!p.struck && p.retiredAt === null, 'Promise ended'); pay(s, who, NEED); p.bond += NEED; return `added ${xdai(NEED)} to the bond`; },
  retire(s, who) { const p = s.promise; must(who === 'agent' && p.retiredAt === null, 'Not yours, or already retired'); p.retiredAt = s.now; return 'withdrew the promise. Step detection goes off, and reports are taken for one more hour'; },
  withdrawBond(s, who) {
    const p = s.promise; must(who === 'agent', 'Not yours');
    must(p.struck || (p.retiredAt !== null && s.now > p.retiredAt + HOUR), 'Still standing behind it');
    const amount = p.bond - p.locked; p.bond = p.locked; s.wallets.agent += amount; return `took back ${xdai(amount)} that was not reserved`;
  },
  report(s, who, recording) {
    const p = s.promise;
    must(!p.struck && (p.retiredAt === null || s.now <= p.retiredAt + HOUR), 'Promise ended');
    must(!s.seen.includes(recording), 'Already reported');
    must(p.bond - p.locked >= NEED, 'Bond is fully reserved');
    pay(s, who, STAKE); s.seen.push(recording); p.locked += NEED;
    s.reports.push({ id: s.reports.length, reporter: who, recording, stake: STAKE, deadline: s.now + HOUR, status: 'open', votes: {}, end: '' });
    return `reported recording ${recording} and put down ${xdai(STAKE)}`;
  },
  admit(s, who, id) {
    const r = s.reports[id]; must(r?.status === 'open', 'Not open');
    must(who === 'agent' || s.now > r.deadline, 'Only the agent, until time runs out');
    s.promise.bond -= BOUNTY; close(s, r, who === 'agent' ? 'admitted' : 'silence'); s.wallets[r.reporter] += BOUNTY + STAKE;
    return `${who === 'agent' ? 'admitted the miss' : 'closed it, because silence counts as yes'}. ${NAMES[r.reporter]} gets ${xdai(BOUNTY + STAKE)}`;
  },
  reject(s, who, id) {
    const r = s.reports[id]; must(r?.status === 'open' && who === 'agent', 'Not yours to answer');
    must(s.now <= r.deadline, 'Too late: silence counted as admitting');
    r.status = 'rejected'; r.deadline = s.now + HOUR; return 'said no';
  },
  goToCourt(s, who, id) {
    const r = s.reports[id]; must(r?.status === 'rejected' && who === r.reporter, 'Not yours, or not rejected');
    must(s.now <= r.deadline, 'Too late'); pay(s, who, FEE); s.wallets.court += FEE; r.status = 'court';
    return `took it to Kleros and paid the ${xdai(FEE)} court fee`;
  },
  closeRejected(s, who, id) {
    const r = s.reports[id]; must(r?.status === 'rejected' && s.now > r.deadline, 'Not yet');
    close(s, r, 'dropped'); s.wallets.agent += STAKE; return `closed it. Nobody went to court in time, so Wobble keeps the ${xdai(STAKE)} stake`;
  },
  // The vote is the simulated part: on Kleros jurors are drawn, vote in phases over days, and the court then calls rule().
  vote(s, who, id, choice) {
    const r = s.reports[id]; must(JURORS.includes(who) && r?.status === 'court', 'Not a juror on an open case');
    must(!(who in r.votes), 'Already voted'); r.votes[who] = choice;
    const cast = Object.values(r.votes), words = `voted: ${CHOICES[choice]}`;
    if (cast.length < JURORS.length) return words;
    const ruling = [1, 2].find(c => cast.filter(v => v === c).length >= 2) ?? 0;
    if (ruling === 1) { s.promise.struck = true; s.promise.bond -= NEED; close(s, r, 'lost'); s.wallets[r.reporter] += NEED + STAKE; }
    else if (ruling === 2) { close(s, r, 'won'); s.wallets.agent += STAKE; }
    else { close(s, r, 'undecided'); s.wallets[r.reporter] += STAKE; }
    return `${words}. The court rules: ${CHOICES[ruling]}`;
  },
};
export const CHOICES = ["Can't decide", 'Yes, Wobble missed it', 'No, or it was not shown'];
export const NAMES = { ann: 'Ann', ben: 'Ben', agent: "Wobble's agent", juror1: 'Juror 1', juror2: 'Juror 2', juror3: 'Juror 3', court: 'Kleros court' };
export const xdai = n => `${(n / 100).toFixed(2)} xDAI`;

// Works on a copy, so a refused transaction changes nothing. Every transaction takes a minute.
export function act(state, who, name, ...args) {
  const s = structuredClone(state), words = RULES[name](s, who, ...args);
  s.log.unshift({ at: s.now, who, words }); s.now += 1; return s;
}
export const skip = (state, minutes) => ({ ...state, now: state.now + minutes });
