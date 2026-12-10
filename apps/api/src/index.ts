import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Server } from 'socket.io';
import { env } from './env.js';
import { authRoutes } from './routes/auth.js';
import { rideRoutes } from './routes/rides.js';
import { driverRoutes } from './routes/drivers.js';
import { lineRoutes } from './routes/lines.js';
import { safetyRoutes } from './routes/safety.js';
import { ratingRoutes } from './routes/ratings.js';
import { geoRoutes } from './routes/geo.js';
import { documentRoutes } from './routes/documents.js';
import { publicRoutes } from './routes/public.js';
import { setupRealtime } from './realtime.js';

mkdirSync(env.uploadsDir, { recursive: true });

const app = Fastify({ logger: true });

await app.register(cors, { origin: true });
await app.register(jwt, { secret: env.jwtSecret });
await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
await app.register(fastifyStatic, {
  root: env.uploadsDir,
  prefix: '/uploads/',
  decorateReply: false,
});

// عند النشر: نفس الخادم يخدم الواجهة المبنية (apps/web/dist)
const webDist = env.webDist ? resolve(env.webDist) : '';
if (webDist && existsSync(webDist)) {
  await app.register(fastifyStatic, { root: webDist, prefix: '/' });
  app.setNotFoundHandler((req, reply) => {
    const url = req.url.split('?')[0];
    if (
      req.method === 'GET' &&
      !url.startsWith('/api') &&
      !url.startsWith('/socket.io') &&
      !url.startsWith('/uploads')
    ) {
      return reply.sendFile('index.html'); // SPA fallback
    }
    return reply.code(404).send({ error: 'غير موجود' });
  });
}

await app.register(authRoutes, { prefix: '/api/auth' });
await app.register(rideRoutes, { prefix: '/api/rides' });
await app.register(driverRoutes, { prefix: '/api/drivers' });
await app.register(lineRoutes, { prefix: '/api/lines' });
await app.register(safetyRoutes, { prefix: '/api/safety' });
await app.register(ratingRoutes, { prefix: '/api/ratings' });
await app.register(geoRoutes, { prefix: '/api/geo' });
await app.register(documentRoutes, { prefix: '/api/documents' });
await app.register(publicRoutes, { prefix: '/api/public' });

app.get('/api/health', async () => ({ ok: true, name: 'women-taxi-api' }));

const io = new Server(app.server, { cors: { origin: true } });
setupRealtime(io, app);

await app.listen({ port: env.port, host: '0.0.0.0' });
console.log(`✅ API ready on http://localhost:${env.port}`);
