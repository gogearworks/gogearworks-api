import 'dotenv/config';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import helmet from '@fastify/helmet';
import routes from './routes.js';
import { originAllowed } from './config.js';

// Build a fully-configured app WITHOUT listening (used by tests via app.inject()).
export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: true, bodyLimit: 1_048_576 }); // 1 MB

  // security headers (API only → no CSP/HTML policy needed)
  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: false });

  // CORS — www + non-www via ALLOWED_ORIGINS; same-origin / curl (no Origin) allowed.
  await app.register(cors, {
    origin: (origin, cb) => cb(null, originAllowed(origin || undefined)),
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  // global rate limit (crew-chat has a tighter per-route cap)
  await app.register(rateLimit, { global: true, max: 200, timeWindow: '1 minute' });

  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not_found' }));
  app.setErrorHandler((err: any, req, reply) => {
    req.log.error(err);
    reply.code(err?.statusCode || 500).send({ error: err?.statusCode ? err.message : 'server_error' });
  });

  await app.register(routes);
  return app;
}
