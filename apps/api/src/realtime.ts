import type { FastifyInstance } from 'fastify';
import type { Server } from 'socket.io';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from './db/client.js';
import { driverProfiles, rides } from './db/schema.js';

let ioInstance: Server | null = null;

export function getIo(): Server | null {
  return ioInstance;
}

type SocketUser = { sub: string; role: string };

export function setupRealtime(io: Server, app: FastifyInstance) {
  ioInstance = io;

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) return next(new Error('unauthorized'));
    try {
      const payload = app.jwt.verify<SocketUser>(token);
      socket.data.user = payload;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as SocketUser;
    socket.join(`user:${user.sub}`);
    if (user.role === 'driver') socket.join('drivers');
    if (user.role === 'admin') socket.join('admins');

    // موقع السائقة أثناء الرحلة → يُبث للعميلة
    socket.on('driver:location', (data: { lat?: number; lng?: number }) => {
      if (user.role !== 'driver') return;
      const lat = Number(data?.lat);
      const lng = Number(data?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      db.update(driverProfiles)
        .set({ lastLat: lat, lastLng: lng })
        .where(eq(driverProfiles.userId, user.sub))
        .run();

      const [activeRide] = db
        .select()
        .from(rides)
        .where(and(eq(rides.driverId, user.sub), inArray(rides.status, ['accepted', 'arrived', 'started'])))
        .all();

      if (activeRide) {
        io.to(`user:${activeRide.customerId}`).emit('driver:location', {
          rideId: activeRide.id,
          lat,
          lng,
        });
      }
    });
  });
}
