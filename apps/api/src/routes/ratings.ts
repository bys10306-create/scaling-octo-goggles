import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { ratings, rides } from '../db/schema.js';
import { authenticate } from '../auth-guard.js';

export async function ratingRoutes(app: FastifyInstance) {
  // تقييم الطرف الآخر بعد اكتمال الرحلة
  app.post('/', { preHandler: [authenticate] }, async (req, reply) => {
    const me = req.user as { sub: string };
    const body = req.body as { rideId?: string; stars?: number; comment?: string };
    const stars = Math.trunc(Number(body?.stars));
    if (!body?.rideId || !Number.isFinite(stars) || stars < 1 || stars > 5) {
      return reply.code(400).send({ error: 'التقييم من 1 إلى 5 نجوم' });
    }

    const [ride] = db.select().from(rides).where(eq(rides.id, body.rideId)).all();
    if (!ride) return reply.code(404).send({ error: 'الرحلة غير موجودة' });
    if (ride.customerId !== me.sub && ride.driverId !== me.sub) {
      return reply.code(403).send({ error: 'غير مصرح' });
    }
    if (ride.status !== 'completed') {
      return reply.code(409).send({ error: 'لا يمكن التقييم قبل اكتمال الرحلة' });
    }

    const rateeId = ride.customerId === me.sub ? ride.driverId : ride.customerId;
    if (!rateeId) return reply.code(409).send({ error: 'لا يوجد طرف آخر للتقييم' });

    const [dup] = db
      .select()
      .from(ratings)
      .where(and(eq(ratings.rideId, ride.id), eq(ratings.raterId, me.sub)))
      .all();
    if (dup) return reply.code(409).send({ error: 'تم التقييم مسبقاً لهذه الرحلة' });

    const rating = {
      id: randomUUID(),
      rideId: ride.id,
      raterId: me.sub,
      rateeId,
      stars,
      comment: body?.comment?.trim() || null,
      createdAt: new Date(),
    };
    db.insert(ratings).values(rating).run();

    // تحديث متوسط التقييم لا يحتاج تخزيناً - يُحسب عند الطلب
    return rating;
  });

  // متوسط تقييم سائقة
  app.get('/driver/:driverId', { preHandler: [authenticate] }, async (req) => {
    const { driverId } = req.params as { driverId: string };
    const rows = db.select().from(ratings).where(eq(ratings.rateeId, driverId)).all();
    const average = rows.length
      ? Math.round((rows.reduce((sum, r) => sum + r.stars, 0) / rows.length) * 10) / 10
      : null;
    return { average, count: rows.length };
  });
}
