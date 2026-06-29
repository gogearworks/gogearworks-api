# GEARWORKS API

Production Fastify (TypeScript, Node 22) service for GEARWORKS: per-wallet factory saves, AI crew chat (JSON + SSE streaming), Vault items + $GEAR claims, and holder gating.

## Run locally
```bash
cp .env.example .env        # fill in values
npm install
npm run dev                 # tsx watch on PORT (default 8080)
npm test                    # in-process tests (no network/DB needed)
```

## Deploy (Railway)
1. Push this folder as its own repo.
2. Set env vars (see `.env.example`). **Do not set PORT** — Railway provides it.
3. Node 22 is pinned 4 ways: `nixpacks.toml`, `.nvmrc`, `package.json` engines, **and** add a Railway env var `NIXPACKS_NODE_VERSION=22`.
4. Start command is `npm start` (`tsx src/index.ts`). A `Dockerfile` is included as an alternative.

## Endpoints
| Method | Path | Notes |
|---|---|---|
| GET | `/` · `/health` · `/version` | health / version + uptime |
| GET | `/api/crew` | list of crew personas (key, name, role) |
| GET | `/api/factory/:wallet` | load factory state |
| POST | `/api/factory/save` | `{ wallet, state }` upsert (≤300 KB) |
| POST | `/api/crew-chat` | `{ persona, messages[] }` → full reply (rate-limited 20/min/IP) |
| POST | `/api/crew-chat/stream` | same body → **SSE** stream: `data:{token}` … `data:{done:true}` |
| GET | `/api/items/:wallet` | Vault balances |
| POST | `/api/items/earn` | `{ wallet, items }` bank loot (server-authoritative, capped) |
| POST | `/api/items/claim` | `{ wallet, idempotencyKey }` claim as $GEAR (idempotent; **off until** `CLAIMS_ENABLED=true`) |
| GET | `/api/holder/:wallet` | holder gate (open to all until `GEAR_MINT` is set) |

## Launch-time toggles (intentionally off pre-launch)
- `GEAR_MINT` empty → demo open to all. Set it (+ `SOLANA_RPC_URL`) to gate play. Holder check fails **open** on RPC error.
- `CLAIMS_ENABLED=false` → claims return `claims_open_at_launch`. Flip to `true` at launch.
- The contract address never touches the backend — it lives only in the frontend `config.js`.

## Architecture
`src/index.ts` (entry/listen) · `src/server.ts` (`buildApp()`: helmet, CORS, rate-limit, error/404) · `src/routes.ts` (all routes) · `src/ai.ts` (personas + OpenRouter JSON/stream) · `src/db.ts` (Supabase service-role) · `src/config.ts` (env) · `src/server.test.ts` (12 tests via `inject`).

## Personas
`boomy` (smelter op), `rivet` (foreman), `sprocket` (rookie), `volt` (engineer), `unit7` (QA-bot).
