import config from '../chain.config.js';
import { agent } from '../agent.js';

export async function POST(request) {
  const key = process.env.WOBBLE_AGENT_KEY;
  if (!config || !key) return Response.json({ error: 'No agent is running.' }, { status: 503 });
  try {
    const ask = await request.json();
    return Response.json(await agent(config, key, ask && typeof ask === 'object' ? ask : {}));
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'The agent could not do that. Try again in a moment.' }, { status: 400 });
  }
}
