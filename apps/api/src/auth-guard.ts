import type { FastifyReply, FastifyRequest } from 'fastify';
import { eq } from 'drizzle-orm';
import { db } from './db/client.js';
import { users } from './db/schema.js';

export async function authenticate(req: FastifyRequest, reply: FastifyReply) {
  try {
    await req.jwtVerify();
  } catch {
    return reply.code(401).send({ error: 'يجب تسجيل الدخول أولاً' });
  }

  // التحقق من أن الحساب ما زال نشطاً (فعالية التعليق فوراً)
  const me = req.user as { sub?: string };
  if (!me?.sub) return reply.code(401).send({ error: 'يجب تسجيل الدخول أولاً' });
  const [user] = db.select().from(users).where(eq(users.id, me.sub)).all();
  if (!user || user.status !== 'active') {
    return reply.code(403).send({ error: 'الحساب موقوف، تواصلي مع الإدارة' });
  }
}

export function requireRole(req: FastifyRequest, reply: FastifyReply, roles: string[]): boolean {
  const user = req.user as { role?: string } | undefined;
  if (!user?.role || !roles.includes(user.role)) {
    reply.code(403).send({ error: 'غير مصرح لك بهذا الإجراء' });
    return false;
  }
  return true;
}
