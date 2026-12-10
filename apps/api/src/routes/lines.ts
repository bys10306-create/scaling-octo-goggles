import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  driverProfiles,
  lineStops,
  lineSubscriptions,
  transportLines,
  users,
} from '../db/schema.js';
import { authenticate, requireRole } from '../auth-guard.js';

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

type LineRow = typeof transportLines.$inferSelect;

function stopsOf(lineId: string) {
  return db
    .select()
    .from(lineStops)
    .where(eq(lineStops.lineId, lineId))
    .orderBy(lineStops.sortOrder)
    .all();
}

function activeSubsOf(lineId: string, month: string) {
  return db
    .select()
    .from(lineSubscriptions)
    .where(
      and(
        eq(lineSubscriptions.lineId, lineId),
        eq(lineSubscriptions.month, month),
        eq(lineSubscriptions.status, 'active'),
      ),
    )
    .all();
}

function withSeats(line: LineRow) {
  const month = currentMonth();
  const taken = activeSubsOf(line.id, month).length;
  return {
    ...line,
    month,
    stops: stopsOf(line.id),
    seatsTaken: taken,
    seatsLeft: Math.max(0, line.capacity - taken),
  };
}

export async function lineRoutes(app: FastifyInstance) {
  // (الجميع) الخطوط النشطة المتاحة
  app.get('/', { preHandler: [authenticate] }, async (req) => {
    const query = req.query as { audience?: string };
    const rows = db
      .select()
      .from(transportLines)
      .where(eq(transportLines.status, 'active'))
      .orderBy(desc(transportLines.createdAt))
      .all();
    const filtered =
      query.audience === 'students' || query.audience === 'employees'
        ? rows.filter((l) => l.audience === query.audience || l.audience === 'both')
        : rows;
    return filtered.map(withSeats);
  });

  // (السائقة) إنشاء خط جديد
  app.post('/', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['driver'])) return;
    const me = req.user as { sub: string };

    const [profile] = db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, me.sub))
      .all();
    if (!profile || profile.verificationStatus !== 'approved') {
      return reply.code(403).send({ error: 'حسابك كسائقة غير موثّق بعد' });
    }

    const body = req.body as {
      title?: string;
      audience?: string;
      description?: string;
      capacity?: number;
      monthlyFeeIqd?: number;
      departureTime?: string;
      days?: string;
      stops?: { lat?: number; lng?: number; label?: string }[];
    };

    const title = body?.title?.trim();
    const fee = Number(body?.monthlyFeeIqd);
    const capacity = Math.min(Math.max(1, Math.trunc(Number(body?.capacity ?? 4))), 20);
    const departureTime = body?.departureTime?.trim();
    const stops = (body?.stops ?? [])
      .map((s) => ({ lat: Number(s.lat), lng: Number(s.lng), label: s.label?.trim() || null }))
      .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng));

    if (!title || !Number.isFinite(fee) || fee <= 0 || !departureTime || stops.length < 2) {
      return reply.code(400).send({
        error: 'أكملي بيانات الخط: الاسم، الأجرة الشهرية، وقت الانطلاق، ومحطتين على الأقل على الخريطة',
      });
    }

    const audience =
      body?.audience === 'students' || body?.audience === 'employees' ? body.audience : 'both';

    const line = {
      id: randomUUID(),
      driverId: me.sub,
      title,
      audience: audience as LineRow['audience'],
      description: body?.description?.trim() || null,
      capacity,
      monthlyFeeIqd: Math.round(fee),
      departureTime,
      days: body?.days?.trim() || 'الأحد - الخميس',
      status: 'active' as const,
      createdAt: new Date(),
    };

    db.insert(transportLines).values(line).run();
    stops.forEach((s, i) => {
      db.insert(lineStops)
        .values({ id: randomUUID(), lineId: line.id, sortOrder: i, label: s.label, lat: s.lat, lng: s.lng })
        .run();
    });

    return withSeats(line);
  });

  // (السائقة) خطوطي مع المشتركات
  app.get('/mine', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['driver'])) return;
    const me = req.user as { sub: string };
    const month = currentMonth();
    const rows = db
      .select()
      .from(transportLines)
      .where(eq(transportLines.driverId, me.sub))
      .orderBy(desc(transportLines.createdAt))
      .all();

    return rows.map((line) => ({
      ...withSeats(line),
      subscribers: db
        .select({
          id: lineSubscriptions.id,
          customerId: lineSubscriptions.customerId,
          name: users.name,
          phone: users.phone,
          month: lineSubscriptions.month,
          status: lineSubscriptions.status,
          paymentStatus: lineSubscriptions.paymentStatus,
          createdAt: lineSubscriptions.createdAt,
        })
        .from(lineSubscriptions)
        .innerJoin(users, eq(users.id, lineSubscriptions.customerId))
        .where(and(eq(lineSubscriptions.lineId, line.id), eq(lineSubscriptions.status, 'active')))
        .orderBy(desc(lineSubscriptions.createdAt))
        .all()
        .filter((s) => s.month === month),
    }));
  });

  // (العميلة) اشتراكاتي
  app.get('/my-subscriptions', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['customer'])) return;
    const me = req.user as { sub: string };
    return db
      .select({
        id: lineSubscriptions.id,
        lineId: lineSubscriptions.lineId,
        month: lineSubscriptions.month,
        status: lineSubscriptions.status,
        paymentStatus: lineSubscriptions.paymentStatus,
        createdAt: lineSubscriptions.createdAt,
        lineTitle: transportLines.title,
        lineTime: transportLines.departureTime,
        lineFee: transportLines.monthlyFeeIqd,
      })
      .from(lineSubscriptions)
      .innerJoin(transportLines, eq(transportLines.id, lineSubscriptions.lineId))
      .where(eq(lineSubscriptions.customerId, me.sub))
      .orderBy(desc(lineSubscriptions.createdAt))
      .all();
  });

  // (العميلة) الاشتراك في خط
  app.post('/:id/subscribe', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['customer'])) return;
    const me = req.user as { sub: string };
    const { id } = req.params as { id: string };
    const month = currentMonth();

    const [line] = db.select().from(transportLines).where(eq(transportLines.id, id)).all();
    if (!line || line.status !== 'active') return reply.code(404).send({ error: 'الخط غير متاح' });

    const [dup] = db
      .select()
      .from(lineSubscriptions)
      .where(
        and(
          eq(lineSubscriptions.lineId, id),
          eq(lineSubscriptions.customerId, me.sub),
          eq(lineSubscriptions.month, month),
        ),
      )
      .all();
    if (dup?.status === 'active') {
      return reply.code(409).send({ error: 'أنت مشتركة في هذا الخط لهذا الشهر' });
    }
    if (activeSubsOf(id, month).length >= line.capacity) {
      return reply.code(409).send({ error: 'اكتمل عدد المقاعد في هذا الخط' });
    }

    if (dup) {
      db.update(lineSubscriptions)
        .set({ status: 'active', paymentStatus: 'unpaid', createdAt: new Date() })
        .where(eq(lineSubscriptions.id, dup.id))
        .run();
      return { ...dup, status: 'active', paymentStatus: 'unpaid' };
    }

    const sub = {
      id: randomUUID(),
      lineId: id,
      customerId: me.sub,
      month,
      status: 'active' as const,
      paymentStatus: 'unpaid' as const,
      createdAt: new Date(),
    };
    db.insert(lineSubscriptions).values(sub).run();
    return sub;
  });

  // (العميلة) إلغاء اشتراك
  app.post('/subscriptions/:id/cancel', { preHandler: [authenticate] }, async (req, reply) => {
    const me = req.user as { sub: string; role: string };
    const { id } = req.params as { id: string };
    const [sub] = db.select().from(lineSubscriptions).where(eq(lineSubscriptions.id, id)).all();
    if (!sub) return reply.code(404).send({ error: 'الاشتراك غير موجود' });
    if (me.role !== 'admin' && sub.customerId !== me.sub) {
      return reply.code(403).send({ error: 'غير مصرح' });
    }
    db.update(lineSubscriptions).set({ status: 'cancelled' }).where(eq(lineSubscriptions.id, id)).run();
    return { ok: true };
  });

  // (السائقة صاحبة الخط أو الإدارة) تأكيد استلام الدفع نقداً
  app.post('/subscriptions/:id/payment', { preHandler: [authenticate] }, async (req, reply) => {
    const me = req.user as { sub: string; role: string };
    const { id } = req.params as { id: string };
    const body = req.body as { paid?: boolean };

    const [sub] = db.select().from(lineSubscriptions).where(eq(lineSubscriptions.id, id)).all();
    if (!sub) return reply.code(404).send({ error: 'الاشتراك غير موجود' });
    const [line] = db.select().from(transportLines).where(eq(transportLines.id, sub.lineId)).all();
    if (!line) return reply.code(404).send({ error: 'الخط غير موجود' });
    if (me.role !== 'admin' && line.driverId !== me.sub) {
      return reply.code(403).send({ error: 'غير مصرح' });
    }

    db.update(lineSubscriptions)
      .set({ paymentStatus: body?.paid ? 'paid' : 'unpaid' })
      .where(eq(lineSubscriptions.id, id))
      .run();
    return { ok: true, paymentStatus: body?.paid ? 'paid' : 'unpaid' };
  });

  // (السائقة صاحبة الخط أو الإدارة) إيقاف/تفعيل الخط
  app.post('/:id/status', { preHandler: [authenticate] }, async (req, reply) => {
    const me = req.user as { sub: string; role: string };
    const { id } = req.params as { id: string };
    const body = req.body as { status?: string };
    const [line] = db.select().from(transportLines).where(eq(transportLines.id, id)).all();
    if (!line) return reply.code(404).send({ error: 'الخط غير موجود' });
    if (me.role !== 'admin' && line.driverId !== me.sub) {
      return reply.code(403).send({ error: 'غير مصرح' });
    }
    const status = body?.status === 'suspended' ? 'suspended' : 'active';
    db.update(transportLines).set({ status }).where(eq(transportLines.id, id)).run();
    return { ok: true, status };
  });

  // (الإدارة) كل الخطوط
  app.get('/all', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['admin'])) return;
    const month = currentMonth();
    return db
      .select({
        id: transportLines.id,
        title: transportLines.title,
        audience: transportLines.audience,
        capacity: transportLines.capacity,
        monthlyFeeIqd: transportLines.monthlyFeeIqd,
        departureTime: transportLines.departureTime,
        status: transportLines.status,
        driverPhone: users.phone,
        createdAt: transportLines.createdAt,
      })
      .from(transportLines)
      .innerJoin(users, eq(users.id, transportLines.driverId))
      .orderBy(desc(transportLines.createdAt))
      .all()
      .map((line) => ({
        ...line,
        seatsTaken: activeSubsOf(line.id, month).length,
      }));
  });
}
