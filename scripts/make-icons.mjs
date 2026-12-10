// مولّد أيقونات التطبيق (PNG) — تشغيل: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'web', 'public', 'icons');

// ─── PNG encoder ────────────────────────────────────────────────────
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}
function encodePng(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ─── drawing helpers ────────────────────────────────────────────────
const lerp = (a, b, t) => Math.round(a + (b - a) * t);

function blend(px, size, x, y, [r, g, b], a) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const i = (y * size + x) * 4;
  const t = a;
  px[i] = lerp(px[i], r, t);
  px[i + 1] = lerp(px[i + 1], g, t);
  px[i + 2] = lerp(px[i + 2], b, t);
  px[i + 3] = 255;
}

function roundedRect(px, size, x0, y0, w, h, rad, color, alpha = 1) {
  for (let y = Math.floor(y0); y < y0 + h; y++) {
    for (let x = Math.floor(x0); x < x0 + w; x++) {
      const cx = Math.min(Math.max(x + 0.5, x0 + rad), x0 + w - rad);
      const cy = Math.min(Math.max(y + 0.5, y0 + rad), y0 + h - rad);
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d <= rad) blend(px, size, x, y, color, alpha);
    }
  }
}

function circle(px, size, cx, cy, rad, color, alpha = 1) {
  for (let y = Math.floor(cy - rad); y < cy + rad; y++) {
    for (let x = Math.floor(cx - rad); x < cx + rad; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const edge = Math.min(1, Math.max(0, rad - d));
      if (d <= rad) blend(px, size, x, y, color, alpha * edge);
    }
  }
}

// ─── icon ──────────────────────────────────────────────────────────
const WHITE = [255, 255, 255];
const CHARCOAL = [28, 26, 23];

function drawIcon(size, maskable) {
  const px = Buffer.alloc(size * size * 4);

  // خلفية متدرجة ذهبية
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = (x + y) / (2 * size);
      const i = (y * size + x) * 4;
      px[i] = lerp(0xdf, 0x8c, t);
      px[i + 1] = lerp(0xbe, 0x6a, t);
      px[i + 2] = lerp(0x5b, 0x14, t);
      px[i + 3] = 255;
    }
  }

  // نسبة الرسم: منطقة آمنة أكبر لأيقونة maskable
  const s = size * (maskable ? 0.72 : 0.9);
  const o = (size - s) / 2;
  const U = (v) => o + v * s;

  // ظل خفيف دائري خلف السيارة
  circle(px, size, U(0.5), U(0.52), 0.26 * s, WHITE, 0.14);

  // سيارة التاكسي
  roundedRect(px, size, U(0.18), U(0.45), 0.64 * s, 0.20 * s, 0.05 * s, WHITE);
  roundedRect(px, size, U(0.30), U(0.32), 0.40 * s, 0.16 * s, 0.04 * s, WHITE);
  roundedRect(px, size, U(0.35), U(0.345), 0.27 * s, 0.105 * s, 0.025 * s, CHARCOAL, 0.9);
  // لوحة الإعلان أعلى السيارة
  roundedRect(px, size, U(0.42), U(0.255), 0.16 * s, 0.055 * s, 0.02 * s, WHITE);
  // العجلات
  circle(px, size, U(0.31), U(0.66), 0.062 * s, CHARCOAL);
  circle(px, size, U(0.69), U(0.66), 0.062 * s, CHARCOAL);
  circle(px, size, U(0.31), U(0.66), 0.026 * s, WHITE);
  circle(px, size, U(0.69), U(0.66), 0.026 * s, WHITE);
  // خط الأرض
  roundedRect(px, size, U(0.16), U(0.73), 0.68 * s, 0.018 * s, 0.009 * s, WHITE, 0.6);

  return encodePng(size, px);
}

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, 'icon-192.png'), drawIcon(192, false));
writeFileSync(join(OUT_DIR, 'icon-512.png'), drawIcon(512, false));
writeFileSync(join(OUT_DIR, 'maskable-512.png'), drawIcon(512, true));
writeFileSync(join(OUT_DIR, 'apple-touch-icon.png'), drawIcon(180, false));
console.log(`icons written to ${OUT_DIR}`);
