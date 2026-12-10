import { resolve } from 'node:path';

export const env = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  dbFile: process.env.DB_FILE ?? './data/taxi.db',
  uploadsDir: resolve(process.env.UPLOADS_DIR ?? './uploads'),
  isDev: process.env.NODE_ENV !== 'production',
  adminPhone: process.env.ADMIN_PHONE ?? '07700000000',
  baseFare: 2000,
  perKm: 500,
};
