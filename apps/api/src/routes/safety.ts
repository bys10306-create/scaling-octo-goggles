import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { db } from '../db/client.js';
import { reports, rides, sosEvents, users } from '../db/schema.js';
import { authenticate, requireRole } from '../auth-guard.js';
import { getIo } from '../realtime.js';

export async function safetyRoutes(app: FastifyInstance) {
  // نداء استغاثة (عميلة أو سائقة) أثناء الرحلة
  app.post('/sos', { preHandler: [authenticate] }, async (req, reply) => {
    const me = req.user as { sub: string };
    const body = req.body as { rideId?: string; lat?: number; lng?: number };
    const rideId = body?.rideId;
    if (!rideId) return reply.code(400).send({ error: 'رقم الرحلة مطلوب' });

    const [ride] = db.select().from(rides).where(eq(rides.id, rideId)).all();
    if (!ride) return reply.code(404).send({ error: 'الرحلة غير موجودة' });
    if (ride.customerId !== me.sub && ride.driverId !== me.sub) {
      return reply.code(403).send({ error: 'غير مصرح' });
    }

    const lat = Number(body?.lat);
    const lng = Number(body?.lng);
    const event = {
      id: randomUUID(),
      rideId,
      userId: me.sub,
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      status: 'open' as const,
      createdAt: new Date(),
    };
    db.insert(sosEvents).values(event).run();

    const [reporter] = db.select().from(users).where(eq(users.id, me.sub)).all();
    getIo()?.to('admins').emit('sos:alert', {
      ...event,
      reporterPhone: reporter?.phone ?? null,
      rideStatus: ride.status,
      pickupLat: ride.pickupLat,
      pickupLng: ride.pickupLng,
    });
    return { ok: true };
  });

  // (الإدارة) الاستغاثات المفتوحة
  app.get('/sos', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['admin'])) return;
    return db
      .select({
        id: sosEvents.id,
        rideId: sosEvents.rideId,
        userId: sosEvents.userId,
        lat: sosEvents.lat,
        lng: sosEvents.lng,
        status: sosEvents.status,
        createdAt: sosEvents.createdAt,
        reporterPhone: users.phone,
        rideStatus: rides.status,
        pickupLat: rides.pickupLat,
        pickupLng: rides.pickupLng,
      })
      .from(sosEvents)
      .innerJoin(users, eq(users.id, sosEvents.userId))
      .leftJoin(rides, eq(rides.id, sosEvents.rideId))
      .where(eq(sosEvents.status, 'open'))
      .orderBy(desc(sosEvents.createdAt))
      .all();
  });

  // (الإدارة) معالجة استغاثة
  app.post('/sos/:id/handle', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['admin'])) return;
    const { id } = req.params as { id: string };
    db.update(sosEvents).set({ status: 'handled' }).where(eq(sosEvents.id, id)).run();
    return { ok: true };
  });

  // بلاغ عن الطرف الآخر في رحلة
  app.post('/reports', { preHandler: [authenticate] }, async (req, reply) => {
    const me = req.user as { sub: string };
    const body = req.body as {
      targetUserId?: string;
      rideId?: string;
      reason?: string;
      details?: string;
    };
    const reason = body?.reason?.trim();
    const targetUserId = body?.targetUserId;
    if (!reason || !targetUserId) {
      return reply.code(400).send({ error: 'السبب والطرف المستهدف مطلوبان' });
    }
    if (targetUserId === me.sub) return reply.code(400).send({ error: 'لا يمكنك الإبلاغ عن نفسك' });

    const [target] = db.select().from(users).where(eq(users.id, targetUserId)).all();
    if (!target) return reply.code(404).send({ error: 'المستخدم غير موجود' });

    const report = {
      id: randomUUID(),
      reporterId: me.sub,
      targetUserId,
      rideId: body?.rideId ?? null,
      reason,
      details: body?.details?.trim() || null,
      status: 'open' as const,
      createdAt: new Date(),
    };
    db.insert(reports).values(report).run();
    getIo()?.to('admins').emit('report:new', report);
    return { ok: true, id: report.id };
  });

  // (الإدارة) البلاغات
  app.get('/reports', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['admin'])) return;
    const reporter = alias(users, 'reporter');
    const target = alias(users, 'target');
    return db
      .select({
        id: reports.id,
        rideId: reports.rideId,
        reason: reports.reason,
        details: reports.details,
        status: reports.status,
        createdAt: reports.createdAt,
        reporterPhone: reporter.phone,
        targetUserId: reports.targetUserId,
        targetPhone: target.phone,
        targetStatus: target.status,
      })
      .from(reports)
      .innerJoin(reporter, eq(reporter.id, reports.reporterId))
      .innerJoin(target, eq(target.id, reports.targetUserId))
      .orderBy(desc(reports.createdAt))
      .all();
  });

  // (الإدارة) حل بلاغ + خيار تعليق الحساب
  app.post('/reports/:id/resolve', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['admin'])) return;
    const { id } = req.params as { id: string };
    const body = req.body as { suspend?: boolean };

    const [report] = db.select().from(reports).where(eq(reports.id, id)).all();
    if (!report) return reply.code(404).send({ error: 'البلاغ غير موجود' });

    db.update(reports).set({ status: 'resolved' }).where(eq(reports.id, id)).run();
    if (body?.suspend) {
      db.update(users).set({ status: 'suspended' }).where(eq(users.id, report.targetUserId)).run();
    }
    return { ok: true };
  });
}
