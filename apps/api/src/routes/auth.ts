import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { driverProfiles, otpCodes, users } from '../db/schema.js';
import { generateOtp, normalizePhone } from '../lib/phone.js';
import { sendSms } from '../lib/sms.js';
import { authenticate } from '../auth-guard.js';
import { env } from '../env.js';

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_THROTTLE_MS = 60 * 1000;

export async function authRoutes(app: FastifyInstance) {
  // طلب رمز التحقق
  app.post('/request-otp', async (req, reply) => {
    const body = req.body as { phone?: string };
    const phone = body?.phone ? normalizePhone(body.phone) : null;
    if (!phone) return reply.code(400).send({ error: 'رقم الهاتف غير صالح' });

    const now = new Date();
    const [last] = db
      .select()
      .from(otpCodes)
      .where(eq(otpCodes.phone, phone))
      .orderBy(desc(otpCodes.createdAt))
      .limit(1)
      .all();

    if (last && now.getTime() - last.createdAt.getTime() < OTP_THROTTLE_MS && !last.usedAt) {
      return reply.code(429).send({ error: 'انتظري دقيقة قبل طلب رمز جديد' });
    }

    const code = generateOtp();
    const otpId = randomUUID();
    db.insert(otpCodes)
      .values({
        id: otpId,
        phone,
        code,
        expiresAt: new Date(now.getTime() + OTP_TTL_MS),
        createdAt: now,
      })
      .run();

    try {
      await sendSms(phone, `رمز التحقق لتطبيق تكسي نسائي: ${code} (صالح 5 دقائق)`);
    } catch (err) {
      app.log.error(err);
      db.delete(otpCodes).where(eq(otpCodes.id, otpId)).run();
      return reply.code(502).send({ error: 'تعذر إرسال رسالة التحقق الآن، حاولي بعد قليل' });
    }

    // في التطوير فقط (طباعة الرمز في السجل) نعيده للواجهة
    return { ok: true, devCode: env.isDev && env.smsProvider === 'console' ? code : undefined };
  });

  // التحقق من الرمز وتسجيل الدخول / إنشاء الحساب
  app.post('/verify-otp', async (req, reply) => {
    const body = req.body as { phone?: string; code?: string; role?: string; name?: string };
    const phone = body?.phone ? normalizePhone(body.phone) : null;
    if (!phone || !body?.code) return reply.code(400).send({ error: 'بيانات ناقصة' });

    const now = new Date();
    const [otp] = db
      .select()
      .from(otpCodes)
      .where(
        and(
          eq(otpCodes.phone, phone),
          eq(otpCodes.code, body.code),
          isNull(otpCodes.usedAt),
          gt(otpCodes.expiresAt, now),
        ),
      )
      .orderBy(desc(otpCodes.createdAt))
      .limit(1)
      .all();

    if (!otp) return reply.code(400).send({ error: 'رمز التحقق غير صحيح أو منتهي الصلاحية' });

    db.update(otpCodes).set({ usedAt: now }).where(eq(otpCodes.id, otp.id)).run();

    let [user] = db.select().from(users).where(eq(users.phone, phone)).limit(1).all();

    if (!user) {
      const role = body.role === 'driver' ? 'driver' : 'customer';
      user = {
        id: randomUUID(),
        phone,
        name: body.name?.trim() || null,
        role,
        status: 'active',
        createdAt: now,
      };
      db.insert(users).values(user).run();
      if (role === 'driver') {
        db.insert(driverProfiles).values({ userId: user.id }).run();
      }
    }

    if (user.status !== 'active') {
      return reply.code(403).send({ error: 'الحساب موقوف، تواصلي مع الإدارة' });
    }

    const token = app.jwt.sign({ sub: user.id, role: user.role, name: user.name }, { expiresIn: '30d' });
    return { token, user };
  });

  // بيانات الحساب الحالي
  app.get('/me', { preHandler: [authenticate] }, async (req) => {
    const me = req.user as { sub: string };
    const [user] = db.select().from(users).where(eq(users.id, me.sub)).all();
    let driverProfile = null;
    if (user?.role === 'driver') {
      [driverProfile] = db.select().from(driverProfiles).where(eq(driverProfiles.userId, me.sub)).all();
    }
    return { user, driverProfile: driverProfile ?? null };
  });
}
