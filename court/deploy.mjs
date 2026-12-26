// Puts the contract on a chain, locks the bond and writes chain.config.js.
// WOBBLE_AGENT_KEY=0x... node court/deploy.mjs <local|chiado|gnosis> <practice|kleros> [case file URI] [jurors]
// "again" as the second word keeps the contract and puts up a new promise, after a ruling struck the old one.
import { readFileSync, writeFileSync } from 'node:fs';
import { open, eventIn, abi } from '../ledger.js';
import { parseEther } from '../vendor/viem.js';
import old from '../chain.config.js';

const [where, how, caseFile = '/case.json', jurors = '3'] = process.argv.slice(2);
const NET = { local: [31337, process.env.LOCAL_RPC ?? 'http://127.0.0.1:8545'], chiado: [10200, 'https://rpc.chiadochain.net'], gnosis: [100, 'https://rpc.gnosischain.com'] }[where];
const KLEROS = '0x9C1dA9A04925bDfDedf0f6421bC7EEa8305F9002', AGENTIC_COURT = 21n;   // Kleros on Gnosis, "xDai Agentic Court (Fast)"
if (!NET || !['practice', 'kleros', 'again'].includes(how) || (how === 'kleros' && where !== 'gnosis') || (how === 'again' && old?.chain !== NET[0])) throw Error('See the usage at the top of this file.');
if (how === 'kleros' && !caseFile.startsWith('/ipfs/')) throw Error('Kleros jurors can only read a case file on IPFS.');

const practice = how === 'again' ? old.practice : how === 'practice', HOUR = 3600n;
const terms = practice ? { bounty: '0.01', stake: '0.001', bond: '0.05' } : { bounty: '0.2', stake: '0.05', bond: process.env.BOND ?? '2.45' };
let config = { chain: NET[0], rpc: NET[1], practice };
const chain = open(config, process.env.WOBBLE_AGENT_KEY), built = n => JSON.parse(readFileSync(new URL(`out/${n}.sol/${n}.json`, import.meta.url)));
const put = async (name, args = []) => { const c = built(name), r = await chain.done(await chain.wallet.deployContract({ abi: c.abi, bytecode: c.bytecode.object, args })); console.log(name, r.contractAddress); return r; };

if (how === 'again') config = { ...old };
else {
  const court = practice ? (await put('PracticeCourt')).contractAddress : KLEROS;
  const own = await put('OwnUp', [court, AGENTIC_COURT, BigInt(jurors), HOUR, HOUR]);
  config = { ...config, contract: own.contractAddress, fromBlock: Number(own.blockNumber) };
}
const mine = open(config, process.env.WOBBLE_AGENT_KEY);
config.promise = Number(await mine.ask('promiseCount'));
await mine.send('makePromise', [caseFile, parseEther(terms.bounty), parseEther(terms.stake)], parseEther(terms.bond));
if (!await mine.ask('live', [BigInt(config.promise)])) throw Error('The promise is not live.');
writeFileSync(new URL('../chain.config.js', import.meta.url), `// Written by court/deploy.mjs.\nexport default ${JSON.stringify(config, null, 2)};\n`);
console.log(config);
