// The whole path on a throwaway chain: report, answer, court, ruling, switch-off. Needs Foundry: forge build --root court && node --test court/path.test.mjs
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { open, hash, eventIn } from '../ledger.js';
import { agent } from '../agent.js';
import { pack, G } from '../core.js';
import { generatePrivateKey, parseEther } from '../vendor/viem.js';

const KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';   // anvil's public test key, never real money
const CONFIG = new URL('../chain.config.js', import.meta.url), kept = readFileSync(CONFIG, 'utf8');
// Money checks leave room for gas: anvil charges about a gwei, Gnosis a few wei.
let anvil, config;
const deploy = how => { execFileSync('node', ['court/deploy.mjs', 'local', how], { cwd: new URL('..', import.meta.url), env: { ...process.env, WOBBLE_AGENT_KEY: KEY, LOCAL_RPC: 'http://127.0.0.1:8546' } }); config = JSON.parse(/export default ([\s\S]*);/.exec(readFileSync(CONFIG, 'utf8'))[1]); };
before(async () => {
  anvil = spawn('anvil', ['--silent', '--port', '8546']); await new Promise(r => setTimeout(r, 1500));
  deploy('practice');
});
after(() => { anvil.kill(); writeFileSync(CONFIG, kept); });

const round = size => Array.from({ length: 900 }, (_, i) => { const t = i / 60; const noise = () => (Math.random() - .5) / 50; return { t, x: .2 * Math.sin(2.5 * t) + noise(), y: G + noise(), z: size * Math.exp(-(((t - 8) / .05) ** 2)) }; });
async function person() {
  const key = generatePrivateKey(), chain = open(config, key), run = ask => agent(config, KEY, ask);
  assert.deepEqual(await run({ drip: chain.account.address }), { sent: true });
  assert.deepEqual(await run({ drip: chain.account.address }), { sent: false });
  return { ...chain, run, purse: () => chain.read.getBalance({ address: chain.account.address }),
    tell: async (size, extra) => { const bytes = pack(round(size)); return eventIn(await chain.send('report', [BigInt(config.promise), hash(bytes), JSON.stringify({ mark: 8, simulated: true, recording: btoa(String.fromCharCode(...bytes)), ...extra })], parseEther('0.001')), 'Reported').reportID; } };
}

test('a real miss is admitted and paid', async () => {
  const p = await person(), had = await p.purse(), id = await p.tell(1.6), { answered } = await p.run({});
  assert.equal(answered[0].admit, true); assert.ok(await p.purse() > had + parseEther('0.007'));
  const { reports, live } = await p.file(); assert.equal(reports.find(r => r.id === id).status, 'closed'); assert.equal(live, true);
});
test('a rejection goes to court, the ruling pays the person and switches Wobble off', async () => {
  const p = await person(), had = await p.purse(), id = await p.tell(0);
  assert.match((await p.run({})).answered[0].reason, /A landing would be/);
  const { _disputeID } = eventIn(await p.send('goToCourt', [id], await p.ask('courtFee')), 'Dispute');
  await assert.rejects(p.run({ rule: [Number(_disputeID), 3] }));
  await p.run({ rule: [Number(_disputeID), 1] });
  const f = await p.file(), r = f.reports.find(r => r.id === id);
  assert.equal(f.live, false); assert.equal(f.promise.struck, true); assert.equal(r.dispute.ruling._ruling, 1n); assert.ok(await p.purse() > had + parseEther('0.007'));
  await assert.rejects(p.tell(0.1), /Promise ended/);
});
test('a new promise switches it back on, and the court can also side with Wobble', async () => {
  deploy('again'); assert.equal(config.promise, 1);
  const p = await person(), id = await p.tell(0.2); await p.run({});
  const { _disputeID } = eventIn(await p.send('goToCourt', [id], await p.ask('courtFee')), 'Dispute');
  await p.run({ rule: [Number(_disputeID), 2] });
  const f = await p.file(); assert.equal(f.live, true); assert.equal(f.promise.won, 1); assert.equal(f.reports.length, 1);
});
test('on real money only three recordings a day are paid without jurors', async () => {
  const p = await person(), before = (await p.file()).promise.bond, seen = [];
  for (let i = 0; i < 4; i++) {
    const bytes = pack(round(1.6));
    if (await p.purse() < parseEther('0.0025')) await p.run({ drip: p.account.address });
    await p.send('report', [BigInt(config.promise), hash(bytes), JSON.stringify({ mark: 8, recording: btoa(String.fromCharCode(...bytes)) })], parseEther('0.001'));
    seen.push((await agent({ ...config, practice: false }, KEY, {})).answered[0].admit);
  }
  assert.deepEqual(seen, [true, true, true, false]); assert.equal((await p.file()).promise.bond, before);
});
test('a stranger cannot add evidence to a case', async () => {
  const p = await person(), stranger = await person(), id = await p.tell(0.3); await assert.rejects(stranger.send('submitEvidence', [id, 'noise']), /Not your case/); await p.run({});
});
test('the practice shortcuts do not exist on the real court', async () => {
  for (const ask of [{ drip: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' }, { rule: [0, 1] }]) await assert.rejects(agent({ ...config, practice: false }, KEY, ask), /No/);
});
test('several phones can ask the agent for practice money at the same moment', async () => {
  const phones = Array.from({ length: 5 }, () => open(config, generatePrivateKey()).account.address);
  assert.deepEqual(await Promise.all(phones.map(drip => agent(config, KEY, { drip }))), phones.map(() => ({ sent: true })));
});
