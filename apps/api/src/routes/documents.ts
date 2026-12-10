import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { createWriteStream, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { documents, users } from '../db/schema.js';
import { authenticate, requireRole } from '../auth-guard.js';
import { env } from '../env.js';

const DOC_TYPES = ['license', 'vehicle_registration', 'id_card'] as const;
type DocType = (typeof DOC_TYPES)[number];
const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export async function documentRoutes(app: FastifyInstance) {
  // (السائقة) رفع مستند صورة
  app.post('/', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['driver'])) return;
    const me = req.user as { sub: string };

    const data = await req.file();
    if (!data) return reply.code(400).send({ error: 'لم يصل أي ملف' });

    const typeField = data.fields.type as { value?: string } | undefined;
    const type = typeField?.value ?? '';
    if (!DOC_TYPES.includes(type as DocType)) {
      return reply.code(400).send({ error: 'نوع المستند غير معروف' });
    }
    const ext = MIME_EXT[data.mimetype];
    if (!ext) return reply.code(400).send({ error: 'الصيغ المدعومة: JPG أو PNG أو WebP' });

    const rel = `${me.sub}/${randomUUID()}.${ext}`;
    const abs = join(env.uploadsDir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    await pipeline(data.file, createWriteStream(abs));

    const doc = {
      id: randomUUID(),
      userId: me.sub,
      type: type as DocType,
      filePath: rel,
      mimeType: data.mimetype,
      status: 'pending' as const,
      createdAt: new Date(),
    };
    db.insert(documents).values(doc).run();
    return doc;
  });

  // (السائقة) مستنداتي
  app.get('/mine', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['driver'])) return;
    const me = req.user as { sub: string };
    return db
      .select()
      .from(documents)
      .where(eq(documents.userId, me.sub))
      .orderBy(desc(documents.createdAt))
      .all();
  });

  // (الإدارة) مستندات سائقة معينة
  app.get('/driver/:userId', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['admin'])) return;
    const { userId } = req.params as { userId: string };
    const [user] = db.select().from(users).where(eq(users.id, userId)).all();
    if (!user) return reply.code(404).send({ error: 'المستخدم غير موجود' });
    const docs = db
      .select()
      .from(documents)
      .where(eq(documents.userId, userId))
      .orderBy(desc(documents.createdAt))
      .all();
    return { user: { id: user.id, phone: user.phone, name: user.name }, documents: docs };
  });

  // (الإدارة) مراجعة مستند
  app.post('/:id/review', { preHandler: [authenticate] }, async (req, reply) => {
    if (!requireRole(req, reply, ['admin'])) return;
    const { id } = req.params as { id: string };
    const body = req.body as { approve?: boolean };
    const [doc] = db.select().from(documents).where(eq(documents.id, id)).all();
    if (!doc) return reply.code(404).send({ error: 'المستند غير موجود' });
    db.update(documents)
      .set({ status: body?.approve ? 'approved' : 'rejected' })
      .where(eq(documents.id, id))
      .run();
    return { ok: true };
  });
}
