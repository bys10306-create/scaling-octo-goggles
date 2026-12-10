import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import { Server } from 'socket.io';
import { env } from './env.js';
import { authRoutes } from './routes/auth.js';
import { rideRoutes } from './routes/rides.js';
import { driverRoutes } from './routes/drivers.js';
import { lineRoutes } from './routes/lines.js';
import { setupRealtime } from './realtime.js';

const app = Fastify({ logger: true });

await app.register(cors, { origin: true });
await app.register(jwt, { secret: env.jwtSecret });

await app.register(authRoutes, { prefix: '/api/auth' });
await app.register(rideRoutes, { prefix: '/api/rides' });
await app.register(driverRoutes, { prefix: '/api/drivers' });
await app.register(lineRoutes, { prefix: '/api/lines' });

app.get('/api/health', async () => ({ ok: true, name: 'women-taxi-api' }));

const io = new Server(app.server, { cors: { origin: true } });
setupRealtime(io, app);

await app.listen({ port: env.port, host: '0.0.0.0' });
console.log(`✅ API ready on http://localhost:${env.port}`);
