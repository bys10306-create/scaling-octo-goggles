import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { driverProfiles, users } from '../db/schema.js';
import { authenticate, requireRole } from '../auth-guard.js';

export async function driverRoutes(app: FastifyInstance) {
  // استكمال/تعديل ملف السائقة
  app.post('/profile', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['driver'])) return;
    const me = req.user as { sub: string };
    const body = req.body as {
      licenseNo?: string;
      vehicleModel?: string;
      vehicleColor?: string;
      plateNo?: string;
    };

    const [profile] = db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, me.sub))
      .all();
    if (!profile) return reply.code(404).send({ error: 'ملف السائقة غير موجود' });

    db.update(driverProfiles)
      .set({
        licenseNo: body?.licenseNo?.trim() || profile.licenseNo,
        vehicleModel: body?.vehicleModel?.trim() || profile.vehicleModel,
        vehicleColor: body?.vehicleColor?.trim() || profile.vehicleColor,
        plateNo: body?.plateNo?.trim() || profile.plateNo,
        verificationStatus: 'pending',
        isAvailable: false,
      })
      .where(eq(driverProfiles.userId, me.sub))
      .run();

    const [updated] = db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, me.sub))
      .all();
    return updated;
  });

  // تفعيل/إيقاف حالة الاتاحة
  app.post('/availability', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['driver'])) return;
    const me = req.user as { sub: string };
    const body = req.body as { available?: boolean };

    const [profile] = db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, me.sub))
      .all();
    if (!profile) return reply.code(404).send({ error: 'ملف السائقة غير موجود' });
    if (body?.available && profile.verificationStatus !== 'approved') {
      return reply.code(403).send({ error: 'لا يمكنك تفعيل الاتاحة قبل توثيق حسابك' });
    }

    db.update(driverProfiles)
      .set({ isAvailable: !!body?.available })
      .where(eq(driverProfiles.userId, me.sub))
      .run();

    const [updated] = db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, me.sub))
      .all();
    return updated;
  });

  // (الإدارة) السائقات بانتظار التوثيق
  app.get('/pending', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['admin'])) return;
    return db
      .select({
        userId: driverProfiles.userId,
        name: users.name,
        phone: users.phone,
        licenseNo: driverProfiles.licenseNo,
        vehicleModel: driverProfiles.vehicleModel,
        vehicleColor: driverProfiles.vehicleColor,
        plateNo: driverProfiles.plateNo,
        verificationStatus: driverProfiles.verificationStatus,
      })
      .from(driverProfiles)
      .innerJoin(users, eq(users.id, driverProfiles.userId))
      .where(eq(driverProfiles.verificationStatus, 'pending'))
      .all();
  });

  // (الإدارة) توثيق سائقة أو رفضها
  app.post('/:userId/verify', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['admin'])) return;
    const { userId } = req.params as { userId: string };
    const body = req.body as { approve?: boolean };

    const [profile] = db
      .select()
      .from(driverProfiles)
      .where(eq(driverProfiles.userId, userId))
      .all();
    if (!profile) return reply.code(404).send({ error: 'ملف السائقة غير موجود' });

    db.update(driverProfiles)
      .set({ verificationStatus: body?.approve ? 'approved' : 'rejected', isAvailable: false })
      .where(eq(driverProfiles.userId, userId))
      .run();
    return { ok: true };
  });
}
