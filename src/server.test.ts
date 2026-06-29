import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from './server.js';
import type { FastifyInstance } from 'fastify';

// Valid base58 pubkey for wallet-validation tests (no network/DB hit on these paths).
const WALLET = 'So11111111111111111111111111111111111111112';
let app: FastifyInstance;

test('boots', async () => { app = await buildApp(); });

test('GET /health → ok', async () => {
  const r = await app.inject({ method: 'GET', url: '/health' });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().ok, true);
});

test('GET /version → has version', async () => {
  const r = await app.inject({ method: 'GET', url: '/version' });
  assert.equal(r.statusCode, 200);
  assert.ok(r.json().version);
});

test('GET /api/crew → 5 personas', async () => {
  const r = await app.inject({ method: 'GET', url: '/api/crew' });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().crew.length, 5);
});

test('GET /api/factory/:wallet → 400 on bad wallet', async () => {
  const r = await app.inject({ method: 'GET', url: '/api/factory/not-a-wallet' });
  assert.equal(r.statusCode, 400);
  assert.equal(r.json().error, 'bad_wallet');
});

test('POST /api/factory/save → 400 on missing wallet', async () => {
  const r = await app.inject({ method: 'POST', url: '/api/factory/save', payload: {} });
  assert.equal(r.statusCode, 400);
});

test('POST /api/crew-chat → 400 on bad persona', async () => {
  const r = await app.inject({ method: 'POST', url: '/api/crew-chat', payload: { persona: 'nope', messages: [{ role: 'user', content: 'hi' }] } });
  assert.equal(r.statusCode, 400);
  assert.equal(r.json().error, 'bad_persona');
});

test('POST /api/crew-chat → graceful fallback with no API key', async () => {
  const r = await app.inject({ method: 'POST', url: '/api/crew-chat', payload: { persona: 'rivet', messages: [{ role: 'user', content: 'hi' }] } });
  assert.equal(r.statusCode, 200);
  assert.ok(typeof r.json().reply === 'string' && r.json().reply.length > 0);
});

test('POST /api/items/claim → locked until launch', async () => {
  const r = await app.inject({ method: 'POST', url: '/api/items/claim', payload: { wallet: WALLET } });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().reason, 'claims_open_at_launch');
});

test('GET /api/holder/:wallet → open pre-launch (no mint set)', async () => {
  const r = await app.inject({ method: 'GET', url: '/api/holder/' + WALLET });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().gated, false);
});

test('unknown route → 404 json', async () => {
  const r = await app.inject({ method: 'GET', url: '/nope' });
  assert.equal(r.statusCode, 404);
  assert.equal(r.json().error, 'not_found');
});

test('closes', async () => { await app.close(); });
