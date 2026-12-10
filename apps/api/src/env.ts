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

  // SMS: console (تطوير) | twilio | http
  smsProvider: process.env.SMS_PROVIDER ?? 'console',
  twilio: {
    sid: process.env.TWILIO_SID ?? '',
    token: process.env.TWILIO_TOKEN ?? '',
    from: process.env.TWILIO_FROM ?? '',
  },
  smsHttpUrl: process.env.SMS_HTTP_URL ?? '',
  smsHttpToken: process.env.SMS_HTTP_TOKEN ?? '',

  // خدمة ملفات الواجهة المبنية (للنشر): مسار مجلد dist أو فارغ
  webDist: process.env.WEB_DIST ?? '',
};
