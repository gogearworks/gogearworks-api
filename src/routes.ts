import type { FastifyInstance } from 'fastify';
import { db } from './db.js';
import { crewReply, crewStream, isValidPersona, personaList } from './ai.js';
import type { SaveBody, CrewChatBody, EarnBody, ClaimBody } from './types.js';
import {
  VERSION, GEAR_MINT, SOLANA_RPC_URL, HOLDER_MIN, CLAIMS_ENABLED,
  STATE_MAX_BYTES, EARN_MAX_PER_ITEM, CLAIM_RATES, originAllowed,
} from './config.js';

// ---- helpers ---------------------------------------------------------------
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const isWallet = (w: unknown): w is string => typeof w === 'string' && BASE58.test(w);

function validMessages(m: unknown): m is { role: string; content: string }[] {
  return Array.isArray(m) && m.length > 0 && m.every(x => x && typeof x.content === 'string');
}

async function isHolder(wallet: string): Promise<{ holder: boolean; gated: boolean; balance: number }> {
  if (!GEAR_MINT || !SOLANA_RPC_URL) return { holder: true, gated: false, balance: 0 }; // pre-launch: open
  try {
    const res = await fetch(SOLANA_RPC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner',
        params: [wallet, { mint: GEAR_MINT }, { encoding: 'jsonParsed' }],
      }),
    });
    const data: any = await res.json();
    let bal = 0;
    for (const a of (data?.result?.value || [])) bal += Number(a?.account?.data?.parsed?.info?.tokenAmount?.uiAmount || 0);
    return { holder: bal > HOLDER_MIN, gated: true, balance: bal };
  } catch (err) {
    console.warn('[holder] RPC failed, failing open:', (err as Error).message);
    return { holder: true, gated: true, balance: 0 }; // never lock players out on RPC hiccup
  }
}

// ---- routes ----------------------------------------------------------------
export default async function routes(app: FastifyInstance) {
  app.get('/', async () => ({ ok: true, service: 'gearworks-api', version: VERSION }));
  app.get('/health', async () => ({ ok: true }));
  app.get('/version', async () => ({ version: VERSION, uptime: Math.round(process.uptime()) }));
  app.get('/api/crew', async () => ({ crew: personaList() }));

  // ---- factory ----
  app.get<{ Params: { wallet: string } }>('/api/factory/:wallet', async (req, reply) => {
    if (!isWallet(req.params.wallet)) return reply.code(400).send({ error: 'bad_wallet' });
    const { data, error } = await db.from('factories').select('state, updated_at').eq('wallet', req.params.wallet).maybeSingle();
    if (error) return reply.code(500).send({ error: 'db' });
    return { state: data?.state ?? null, updated_at: data?.updated_at ?? null };
  });

  app.post<{ Body: SaveBody }>('/api/factory/save', async (req, reply) => {
    const { wallet, state } = req.body || ({} as SaveBody);
    if (!isWallet(wallet)) return reply.code(400).send({ error: 'bad_wallet' });
    if (state == null || typeof state !== 'object') return reply.code(400).send({ error: 'bad_state' });
    if (Buffer.byteLength(JSON.stringify(state)) > STATE_MAX_BYTES) return reply.code(413).send({ error: 'state_too_large' });
    const { error } = await db.from('factories')
      .upsert({ wallet, state, updated_at: new Date().toISOString() }, { onConflict: 'wallet' });
    if (error) return reply.code(500).send({ error: 'db' });
    return { ok: true };
  });

  // ---- crew chat (JSON) ----
  app.post<{ Body: CrewChatBody }>('/api/crew-chat',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { persona, messages } = req.body || ({} as CrewChatBody);
      if (!persona || !isValidPersona(persona)) return reply.code(400).send({ error: 'bad_persona' });
      if (!validMessages(messages)) return reply.code(400).send({ error: 'bad_messages' });
      return { reply: await crewReply(persona, messages) };
    });

  // ---- crew chat (SSE stream) ----
  app.post<{ Body: CrewChatBody }>('/api/crew-chat/stream',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { persona, messages } = req.body || ({} as CrewChatBody);
      if (!persona || !isValidPersona(persona)) return reply.code(400).send({ error: 'bad_persona' });
      if (!validMessages(messages)) return reply.code(400).send({ error: 'bad_messages' });

      const raw = reply.raw;
      raw.setHeader('Content-Type', 'text/event-stream');
      raw.setHeader('Cache-Control', 'no-cache, no-transform');
      raw.setHeader('Connection', 'keep-alive');
      const origin = req.headers.origin as string | undefined;
      if (origin && originAllowed(origin)) raw.setHeader('Access-Control-Allow-Origin', origin);
      reply.hijack();
      const send = (o: any) => raw.write(`data: ${JSON.stringify(o)}\n\n`);
      try { await crewStream(persona, messages, (tok) => send({ token: tok })); send({ done: true }); }
      catch { send({ error: 'stream_failed' }); }
      raw.end();
    });

  // ---- items / Vault ----
  app.get<{ Params: { wallet: string } }>('/api/items/:wallet', async (req, reply) => {
    if (!isWallet(req.params.wallet)) return reply.code(400).send({ error: 'bad_wallet' });
    const { data, error } = await db.from('factory_items').select('items').eq('wallet', req.params.wallet).maybeSingle();
    if (error) return reply.code(500).send({ error: 'db' });
    return { items: (data?.items as any) || {} };
  });

  app.post<{ Body: EarnBody }>('/api/items/earn', async (req, reply) => {
    const { wallet, items } = req.body || ({} as EarnBody);
    if (!isWallet(wallet)) return reply.code(400).send({ error: 'bad_wallet' });
    if (!items || typeof items !== 'object') return reply.code(400).send({ error: 'bad_items' });

    const deltas: Record<string, number> = {};
    for (const [k, v] of Object.entries(items)) {
      const n = Math.floor(Number(v));
      if (!Number.isFinite(n) || n <= 0) continue;
      deltas[k] = Math.min(n, EARN_MAX_PER_ITEM);
    }
    if (Object.keys(deltas).length === 0) return reply.code(400).send({ error: 'no_items' });

    const { data, error: readErr } = await db.from('factory_items').select('items').eq('wallet', wallet).maybeSingle();
    if (readErr) return reply.code(500).send({ error: 'db' });
    const current: Record<string, number> = (data?.items as any) || {};
    for (const [k, n] of Object.entries(deltas)) current[k] = (Number(current[k]) || 0) + n;

    const { error: upErr } = await db.from('factory_items')
      .upsert({ wallet, items: current, updated_at: new Date().toISOString() }, { onConflict: 'wallet' });
    if (upErr) return reply.code(500).send({ error: 'db' });
    return { ok: true, items: current };
  });

  app.post<{ Body: ClaimBody }>('/api/items/claim', async (req, reply) => {
    const { wallet, idempotencyKey } = req.body || ({} as ClaimBody);
    if (!isWallet(wallet)) return reply.code(400).send({ error: 'bad_wallet' });
    if (!CLAIMS_ENABLED) return reply.send({ ok: false, reason: 'claims_open_at_launch' });

    if (idempotencyKey) {
      const { data: existing } = await db.from('claims').select('amount, items').eq('idempotency_key', idempotencyKey).maybeSingle();
      if (existing) return { ok: true, amount: Number(existing.amount), items: existing.items, replayed: true };
    }

    const { data, error } = await db.from('factory_items').select('items').eq('wallet', wallet).maybeSingle();
    if (error) return reply.code(500).send({ error: 'db' });
    const items: Record<string, number> = (data?.items as any) || {};
    let amount = 0;
    for (const [k, v] of Object.entries(items)) amount += (Number(v) || 0) * (CLAIM_RATES[k] || 0);
    if (amount <= 0) return reply.send({ ok: false, reason: 'nothing_to_claim' });

    const { error: claimErr } = await db.from('claims').insert({ wallet, amount, items, idempotency_key: idempotencyKey || null });
    if (claimErr) return reply.code(500).send({ error: 'db' });
    await db.from('factory_items').upsert({ wallet, items: {}, updated_at: new Date().toISOString() }, { onConflict: 'wallet' });
    return { ok: true, amount, items };
  });

  // ---- holder gate ----
  app.get<{ Params: { wallet: string } }>('/api/holder/:wallet', async (req, reply) => {
    if (!isWallet(req.params.wallet)) return reply.code(400).send({ error: 'bad_wallet' });
    return await isHolder(req.params.wallet);
  });
}
