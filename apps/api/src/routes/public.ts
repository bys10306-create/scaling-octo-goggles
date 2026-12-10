import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { driverProfiles, rides } from '../db/schema.js';

export async function publicRoutes(app: FastifyInstance) {
  // تتبع عام برابط المشاركة (بدون تسجيل دخول) - بيانات محدودة فقط
  app.get('/track/:token', async (req, reply) => {
    const { token } = req.params as { token: string };
    if (!token || token.length < 16) return reply.code(404).send({ error: 'رابط التتبع غير صالح' });

    const [ride] = db.select().from(rides).where(eq(rides.shareToken, token)).all();
    if (!ride) return reply.code(404).send({ error: 'رابط التتبع غير موجود' });

    let driverPos: { lat: number; lng: number } | null = null;
    let vehicle: { model: string | null; color: string | null; plate: string | null } | null = null;

    if (ride.driverId) {
      const [dp] = db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, ride.driverId))
        .all();
      if (dp) {
        if (dp.lastLat != null && dp.lastLng != null) {
          driverPos = { lat: dp.lastLat, lng: dp.lastLng };
        }
        vehicle = { model: dp.vehicleModel, color: dp.vehicleColor, plate: dp.plateNo };
      }
    }

    return {
      status: ride.status,
      pickup: { lat: ride.pickupLat, lng: ride.pickupLng },
      dropoff: { lat: ride.dropoffLat, lng: ride.dropoffLng },
      driverPos,
      vehicle,
      fareIqd: ride.fareIqd,
      createdAt: ride.createdAt,
    };
  });
}
