import { env } from '../env.js';

/**
 * إرسال رسالة SMS حسب المزود المضبوط في البيئة:
 *  - console: طباعة في السجل (تطوير فقط)
 *  - twilio: عبر واجهة Twilio
 *  - http: بوابة SMS محلية عبر POST JSON { to, message }
 */
export async function sendSms(phone: string, message: string): Promise<void> {
  const provider = env.smsProvider;

  if (provider === 'twilio') {
    if (!env.twilio.sid || !env.twilio.token || !env.twilio.from) {
      throw new Error('إعدادات Twilio ناقصة (TWILIO_SID / TWILIO_TOKEN / TWILIO_FROM)');
    }
    const body = new URLSearchParams({
      To: `+964${phone.replace(/^0/, '')}`,
      From: env.twilio.from,
      Body: message,
    });
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${env.twilio.sid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${env.twilio.sid}:${env.twilio.token}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      },
    );
    if (!res.ok) throw new Error(`Twilio: HTTP ${res.status}`);
    return;
  }

  if (provider === 'http') {
    if (!env.smsHttpUrl) throw new Error('SMS_HTTP_URL غير محدد');
    const res = await fetch(env.smsHttpUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.smsHttpToken ? { Authorization: `Bearer ${env.smsHttpToken}` } : {}),
      },
      body: JSON.stringify({ to: phone, message }),
    });
    if (!res.ok) throw new Error(`SMS gateway: HTTP ${res.status}`);
    return;
  }

  // console
  console.log(`📱 SMS to ${phone}: ${message}`);
}
