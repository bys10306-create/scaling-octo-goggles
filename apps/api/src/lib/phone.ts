import { randomInt } from 'node:crypto';

/**
 * توحيد صيغة رقم الهاتف العراقي إلى 07XXXXXXXXX.
 * يقبل: 07701234567 أو +9647701234567 أو 9647701234567 أو 7701234567
 */
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  let d = digits;
  if (d.startsWith('964')) d = d.slice(3);
  if (d.startsWith('0')) {
    return /^07\d{9}$/.test(d) ? d : null;
  }
  return /^7\d{9}$/.test(d) ? `0${d}` : null;
}

export function generateOtp(): string {
  return String(randomInt(100000, 999999));
}
