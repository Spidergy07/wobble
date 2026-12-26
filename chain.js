// The light part: one question to the contract, asked before Wobble switches step detection on.
import config from './chain.config.js';
export { config };
const LAST = 'wobble-promise';

// true: the promise stands. false: a ruling struck it, it was withdrawn, or the bond ran out. null: could not ask.
export async function standing() {
  if (!config) return null;
  const key = config.contract + config.promise;
  try {
    const data = '0xc5260882' + config.promise.toString(16).padStart(64, '0');   // live(uint256)
    const r = await fetch(config.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(4000),
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: config.contract, data }, 'latest'] }) });
    const { result } = await r.json();
    if (!/^0x0{63}[01]$/.test(result)) throw Error();
    const live = result.endsWith('1');
    try { localStorage.setItem(LAST, JSON.stringify([key, live])); } catch { /* private mode */ }
    return live;
  } catch {
    try { const [k, live] = JSON.parse(localStorage.getItem(LAST)); return k === key ? live : null; } catch { return null; }
  }
}
