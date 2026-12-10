import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { mkdirSync } from 'node:fs';
import { Server } from 'socket.io';
import { env } from './env.js';
import { authRoutes } from './routes/auth.js';
import { rideRoutes } from './routes/rides.js';
import { driverRoutes } from './routes/drivers.js';
import { lineRoutes } from './routes/lines.js';
import { safetyRoutes } from './routes/safety.js';
import { ratingRoutes } from './routes/ratings.js';
import { documentRoutes } from './routes/documents.js';
import { publicRoutes } from './routes/public.js';
import { setupRealtime } from './realtime.js';

mkdirSync(env.uploadsDir, { recursive: true });

const app = Fastify({ logger: true });

await app.register(cors, { origin: true });
await app.register(jwt, { secret: env.jwtSecret });
await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
await app.register(fastifyStatic, { root: env.uploadsDir, prefix: '/uploads/' });

await app.register(authRoutes, { prefix: '/api/auth' });
await app.register(rideRoutes, { prefix: '/api/rides' });
await app.register(driverRoutes, { prefix: '/api/drivers' });
await app.register(lineRoutes, { prefix: '/api/lines' });
await app.register(safetyRoutes, { prefix: '/api/safety' });
await app.register(ratingRoutes, { prefix: '/api/ratings' });
await app.register(documentRoutes, { prefix: '/api/documents' });
await app.register(publicRoutes, { prefix: '/api/public' });

app.get('/api/health', async () => ({ ok: true, name: 'women-taxi-api' }));

const io = new Server(app.server, { cors: { origin: true } });
setupRealtime(io, app);

await app.listen({ port: env.port, host: '0.0.0.0' });
console.log(`✅ API ready on http://localhost:${env.port}`);
