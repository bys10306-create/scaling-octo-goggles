import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from './client.js';
import { users } from './schema.js';
import { env } from '../env.js';

const [existing] = db.select().from(users).where(eq(users.phone, env.adminPhone)).all();

if (existing) {
  console.log(`حساب الإدارة موجود مسبقاً: ${env.adminPhone}`);
} else {
  db.insert(users)
    .values({
      id: randomUUID(),
      phone: env.adminPhone,
      name: 'الإدارة',
      role: 'admin',
      createdAt: new Date(),
    })
    .run();
  console.log(`تم إنشاء حساب الإدارة: ${env.adminPhone}`);
}
