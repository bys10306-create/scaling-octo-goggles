import type { FastifyReply, FastifyRequest } from 'fastify';

export async function authenticate(req: FastifyRequest, reply: FastifyReply) {
  try {
    await req.jwtVerify();
  } catch {
    return reply.code(401).send({ error: 'يجب تسجيل الدخول أولاً' });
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
