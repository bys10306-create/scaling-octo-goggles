import type { FastifyInstance } from 'fastify';
import { randomBytes, randomUUID } from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { driverProfiles, rideEvents, rides } from '../db/schema.js';
import { authenticate, requireRole } from '../auth-guard.js';
import { roadRoute } from '../lib/routing.js';
import { env } from '../env.js';
import { getIo } from '../realtime.js';

const ACTIVE_STATUSES: RideRow['status'][] = ['requested', 'accepted', 'arrived', 'started'];

type RideRow = typeof rides.$inferSelect;

function emitRideUpdate(ride: RideRow) {
  const io = getIo();
  if (!io) return;
  io.to(`user:${ride.customerId}`).emit('ride:updated', ride);
  if (ride.driverId) io.to(`user:${ride.driverId}`).emit('ride:updated', ride);
  io.to('admins').emit('ride:updated', ride);
}

const TRANSITIONS: Record<string, { from: string[]; roles: string[] }> = {
  arrived: { from: ['accepted'], roles: ['driver'] },
  started: { from: ['arrived'], roles: ['driver'] },
  completed: { from: ['started'], roles: ['driver'] },
  cancelled: { from: ['requested', 'accepted', 'arrived'], roles: ['customer', 'driver'] },
};

export async function rideRoutes(app: FastifyInstance) {
  // طلب رحلة (العميلة)
  app.post('/', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['customer'])) return;
    const me = req.user as { sub: string };
    const body = req.body as {
      pickup?: { lat?: number; lng?: number; label?: string };
      dropoff?: { lat?: number; lng?: number; label?: string };
    };

    const pLat = Number(body?.pickup?.lat);
    const pLng = Number(body?.pickup?.lng);
    const dLat = Number(body?.dropoff?.lat);
    const dLng = Number(body?.dropoff?.lng);
    if (![pLat, pLng, dLat, dLng].every(Number.isFinite)) {
      return reply.code(400).send({ error: 'حددي موقع الانطلاق والوجهة على الخريطة' });
    }

    const [existing] = db
      .select()
      .from(rides)
      .where(and(eq(rides.customerId, me.sub), inArray(rides.status, ACTIVE_STATUSES)))
      .all();
    if (existing) return reply.code(409).send({ error: 'لديك رحلة نشطة بالفعل', ride: existing });

    // المسافة الفعلية على الطرق (مع الرجوع لخط مستقيم عند تعذر الخدمة)
    const route = await roadRoute(pLat, pLng, dLat, dLng);
    const distanceKm = route.distanceKm;
    const fareIqd = Math.max(env.baseFare, Math.round((env.baseFare + env.perKm * distanceKm) / 250) * 250);
    const now = new Date();

    const ride = {
      id: randomUUID(),
      customerId: me.sub,
      driverId: null,
      pickupLat: pLat,
      pickupLng: pLng,
      pickupLabel: body.pickup?.label ?? null,
      dropoffLat: dLat,
      dropoffLng: dLng,
      dropoffLabel: body.dropoff?.label ?? null,
      distanceKm,
      fareIqd,
      status: 'requested' as const,
      cancelReason: null,
      createdAt: now,
      acceptedAt: null,
      startedAt: null,
      completedAt: null,
    };

    db.insert(rides).values(ride).run();
    db.insert(rideEvents)
      .values({ id: randomUUID(), rideId: ride.id, status: 'requested', createdAt: now })
      .run();

    getIo()?.to('drivers').emit('ride:requested', ride);
    return ride;
  });

  // الرحلات المفتوحة (السائقة)
  app.get('/open', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['driver'])) return;
    return db
      .select()
      .from(rides)
      .where(eq(rides.status, 'requested'))
      .orderBy(desc(rides.createdAt))
      .all();
  });

  // رحلاتي
  app.get('/mine', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['customer', 'driver', 'admin'])) return;
    const me = req.user as { sub: string; role: string };
    if (me.role === 'admin') {
      return db.select().from(rides).orderBy(desc(rides.createdAt)).limit(50).all();
    }
    if (me.role === 'driver') {
      return db
        .select()
        .from(rides)
        .where(eq(rides.driverId, me.sub))
        .orderBy(desc(rides.createdAt))
        .limit(50)
        .all();
    }
    return db
      .select()
      .from(rides)
      .where(eq(rides.customerId, me.sub))
      .orderBy(desc(rides.createdAt))
      .limit(50)
      .all();
  });

  // تفاصيل رحلة
  app.get('/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const me = req.user as { sub: string; role: string };
    const { id } = req.params as { id: string };
    const [ride] = db.select().from(rides).where(eq(rides.id, id)).all();
    if (!ride) return reply.code(404).send({ error: 'الرحلة غير موجودة' });
    const allowed = me.role === 'admin' || ride.customerId === me.sub || ride.driverId === me.sub;
    if (!allowed) return reply.code(403).send({ error: 'غير مصرح' });
    return ride;
  });

  // قبول الرحلة (السائقة)
  app.post('/:id/accept', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['driver'])) return;
    const me = req.user as { sub: string };
    const { id } = req.params as { id: string };

    const [profile] = db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, me.sub))
      .all();
    if (!profile || profile.verificationStatus !== 'approved') {
      return reply.code(403).send({ error: 'حسابك كسائقة غير موثّق بعد' });
    }
    if (!profile.isAvailable) return reply.code(400).send({ error: 'فعّلي حالة الاتاحة أولاً' });

    const [ride] = db.select().from(rides).where(eq(rides.id, id)).all();
    if (!ride) return reply.code(404).send({ error: 'الرحلة غير موجودة' });
    if (ride.status !== 'requested') return reply.code(409).send({ error: 'الرحلة لم تعد متاحة' });

    const now = new Date();
    db.update(rides)
      .set({ driverId: me.sub, status: 'accepted', acceptedAt: now })
      .where(eq(rides.id, id))
      .run();
    db.update(driverProfiles)
      .set({ isAvailable: false })
      .where(eq(driverProfiles.userId, me.sub))
      .run();
    db.insert(rideEvents)
      .values({ id: randomUUID(), rideId: id, status: 'accepted', createdAt: now })
      .run();

    const [updated] = db.select().from(rides).where(eq(rides.id, id)).all();
    getIo()?.to('drivers').emit('ride:taken', { id });
    if (updated) emitRideUpdate(updated);
    return updated;
  });

  // مشاركة الرحلة برابط تتبع عام (أثناء الرحلة النشطة)
  app.post('/:id/share', { preHandler: [authenticate] }, async (req, reply) => {
    const me = req.user as { sub: string; role: string };
    const { id } = req.params as { id: string };
    const [ride] = db.select().from(rides).where(eq(rides.id, id)).all();
    if (!ride) return reply.code(404).send({ error: 'الرحلة غير موجودة' });
    if (me.role !== 'admin' && ride.customerId !== me.sub && ride.driverId !== me.sub) {
      return reply.code(403).send({ error: 'غير مصرح' });
    }
    if (!ACTIVE_STATUSES.includes(ride.status)) {
      return reply.code(409).send({ error: 'يمكن المشاركة أثناء الرحلة النشطة فقط' });
    }
    const token = ride.shareToken ?? randomBytes(16).toString('hex');
    if (!ride.shareToken) {
      db.update(rides).set({ shareToken: token }).where(eq(rides.id, id)).run();
    }
    return { token };
  });

  // تحديث حالة الرحلة
  app.post('/:id/status', { preHandler: [authenticate] }, async (req, reply) => {
    const me = req.user as { sub: string; role: string };
    const { id } = req.params as { id: string };
    const body = req.body as { status?: string; reason?: string };
    const target = body?.status ?? '';
    const rule = TRANSITIONS[target];
    if (!rule) return reply.code(400).send({ error: 'حالة غير معروفة' });
    if (!rule.roles.includes(me.role)) return reply.code(403).send({ error: 'غير مصرح' });

    const [ride] = db.select().from(rides).where(eq(rides.id, id)).all();
    if (!ride) return reply.code(404).send({ error: 'الرحلة غير موجودة' });
    if (!rule.from.includes(ride.status)) {
      return reply.code(409).send({ error: 'لا يمكن الانتقال لهذه الحالة الآن' });
    }
    if (me.role === 'driver' && ride.driverId !== me.sub) {
      return reply.code(403).send({ error: 'هذه الرحلة ليست لك' });
    }
    if (me.role === 'customer' && ride.customerId !== me.sub) {
      return reply.code(403).send({ error: 'هذه الرحلة ليست لك' });
    }

    const now = new Date();
    const patch: Partial<RideRow> = { status: target as RideRow['status'] };
    if (target === 'started') patch.startedAt = now;
    if (target === 'completed') patch.completedAt = now;
    if (target === 'cancelled') patch.cancelReason = body.reason ?? null;

    db.update(rides).set(patch).where(eq(rides.id, id)).run();

    if ((target === 'completed' || target === 'cancelled') && ride.driverId) {
      db.update(driverProfiles)
        .set({ isAvailable: true })
        .where(eq(driverProfiles.userId, ride.driverId))
        .run();
    }

    db.insert(rideEvents)
      .values({ id: randomUUID(), rideId: id, status: target, createdAt: now })
      .run();

    const [updated] = db.select().from(rides).where(eq(rides.id, id)).all();
    if (updated) emitRideUpdate(updated);
    return updated;
  });
}
