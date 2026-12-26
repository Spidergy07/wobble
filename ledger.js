// Everything that needs the full chain library. Loaded only by the report screen, the court page, the agent and the tools.
import { createPublicClient, createWalletClient, http, keccak256, parseAbi, parseEventLogs, formatEther, privateKeyToAccount, generatePrivateKey, gnosis, gnosisChiado, foundry } from './vendor/viem.js';

export const abi = parseAbi([
  'struct Promise { address agent; uint256 bounty; uint256 stake; uint256 bond; uint256 locked; uint256 retiredAt; bool struck; uint32 admitted; uint32 lost; uint32 won; }',
  'function promises(uint256) view returns (Promise)',
  'function reports(uint256) view returns (uint256 promiseID, address reporter, uint256 stake, uint256 bounty, uint256 reserve, uint256 deadline, uint256 feePaid, uint8 status)',
  'function live(uint256) view returns (bool)', 'function courtFee() view returns (uint256)', 'function COURT() view returns (address)', 'function promiseCount() view returns (uint256)',
  'function makePromise(string caseFile, uint256 bounty, uint256 stake) payable returns (uint256)',
  'function report(uint256 promiseID, bytes32 recording, string evidence) payable returns (uint256)',
  'function admit(uint256 reportID)', 'function topUp(uint256 id) payable', 'function reject(uint256 reportID, string reason)',
  'function goToCourt(uint256 reportID) payable returns (uint256)', 'function submitEvidence(uint256 reportID, string evidence)',
  'event Evidence(address indexed _arbitrator, uint256 indexed _evidenceGroupID, address indexed _party, string _evidence)',
  'event Dispute(address indexed _arbitrator, uint256 indexed _disputeID, uint256 _metaEvidenceID, uint256 _evidenceGroupID)',
  'event Ruling(address indexed _arbitrator, uint256 indexed _disputeID, uint256 _ruling)',
  'event Reported(uint256 indexed reportID, uint256 indexed promiseID, address reporter, bytes32 recording)',
  'event Paid(uint256 indexed reportID, address indexed to, uint256 amount)',
]);
export const courtAbi = parseAbi(['function giveRuling(uint256 id, uint256 ruling)']);
const STATUS = ['', 'open', 'rejected', 'court', 'closed'];
export const chainOf = id => [gnosis, gnosisChiado, foundry].find(c => c.id === id);
export const money = wei => `${+(+formatEther(wei)).toFixed(4)} xDAI`;
export const hash = bytes => keccak256(bytes);

// Two requests to the agent at the same moment pick the same number for their transactions, and one is refused. That one tries again.
async function patiently(run) {
  for (let tries = 5; ; tries--) {
    try { return await run(); }
    catch (e) { if (tries < 2 || !/nonce|underpriced|already known/i.test(e.message)) throw e; await new Promise(r => setTimeout(r, 500 + Math.random() * 2000)); }
  }
}

export function open(config, key) {
  const chain = chainOf(config.chain), transport = http(config.rpc, { timeout: 15000, retryCount: 2 });
  const read = createPublicClient({ chain, transport, pollingInterval: 1500 });
  const contract = { address: config.contract, abi };
  const account = key && privateKeyToAccount(key), wallet = account && createWalletClient({ account, chain, transport });

  async function done(sent) {
    const receipt = await read.waitForTransactionReceipt({ hash: sent, timeout: 60000 });
    if (receipt.status !== 'success') throw Error('The chain turned this down.');
    return receipt;
  }
  async function send(functionName, args, value = 0n, to = contract) {
    await read.simulateContract({ ...to, functionName, args, value, account });    // fails here with the contract's own words, before paying gas
    return done(await patiently(() => wallet.writeContract({ ...to, functionName, args, value })));
  }
  const give = async (to, value) => done(await patiently(() => wallet.sendTransaction({ to, value })));
  const ask = (functionName, args = []) => read.readContract({ ...contract, functionName, args });

  // The whole public file: the promise, and every report with what each side said and what happened.
  async function file(id = BigInt(config.promise)) {
    const [promise, live, fee, raw] = await Promise.all([ask('promises', [id]), ask('live', [id]), ask('courtFee'),
      read.getLogs({ address: config.contract, fromBlock: BigInt(config.fromBlock) })]);
    const logs = parseEventLogs({ abi, logs: raw }), of = name => logs.filter(l => l.eventName === name).map(l => ({ ...l.args, tx: l.transactionHash }));
    const reports = await Promise.all(of('Reported').filter(r => r.promiseID === id).map(async r => {
      const [, reporter, stake, bounty, , deadline, feePaid, status] = await ask('reports', [r.reportID]);
      const dispute = of('Dispute').find(d => d._evidenceGroupID === r.reportID);
      return { id: r.reportID, tx: r.tx, recording: r.recording, reporter, stake, bounty, deadline: Number(deadline), feePaid, status: STATUS[status],
        evidence: of('Evidence').filter(e => e._evidenceGroupID === r.reportID).map(e => ({ party: e._party, text: e._evidence, tx: e.tx })),
        dispute: dispute && { id: dispute._disputeID, tx: dispute.tx, ruling: of('Ruling').find(x => x._disputeID === dispute._disputeID) },
        paid: of('Paid').filter(p => p.reportID === r.reportID) };
    }));
    return { promise, live, fee, reports: reports.reverse() };
  }
  return { read, wallet, account, ask, send, give, done, file };
}

// This phone's own wallet. It holds only what is put into it here, never the person's real one.
export function pocket() {
  let key = localStorage.getItem('wobble-wallet');
  if (!key) localStorage.setItem('wobble-wallet', key = generatePrivateKey());
  return key;
}
export const eventIn = (receipt, eventName) => parseEventLogs({ abi, logs: receipt.logs, eventName })[0].args;
// Wakes the agent, or asks it for something only a practice run allows.
export const ring = ask => fetch('api/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ask) })
  .then(async r => { const a = await r.json(); if (!r.ok) throw Error(a.error); return a; });
