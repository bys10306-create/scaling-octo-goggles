import type { FastifyInstance } from 'fastify';
import { authenticate } from '../auth-guard.js';
import { roadRoute } from '../lib/routing.js';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const APP_AGENT = 'WomenTaxiBasra/0.1 (women-only taxi web app)';

type NominatimRow = { display_name: string; lat: string; lon: string };

// احترام سياسة Nominatim: طلب واحد كل ثانية تقريباً لكل مستخدم
const lastSearchAt = new Map<string, number>();

export async function geoRoutes(app: FastifyInstance) {
  // بحث عن عنوان بالاسم (Nominatim / OpenStreetMap)
  app.get('/search', { preHandler: [authenticate] }, async (req, reply) => {
    const { q } = req.query as { q?: string };
    const query = q?.trim();
    if (!query || query.length < 3) return reply.code(400).send({ error: 'اكتبي 3 أحرف على الأقل' });

    const now = Date.now();
    const last = lastSearchAt.get(req.ip) ?? 0;
    if (now - last < 1100) return reply.code(429).send({ error: 'انتظري لحظة قبل بحث جديد' });
    lastSearchAt.set(req.ip, now);

    const url = `${NOMINATIM}?format=jsonv2&limit=5&accept-language=ar&countrycodes=iq&q=${encodeURIComponent(query)}`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': APP_AGENT },
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = (await res.json()) as NominatimRow[];
      return rows.map((r) => ({
        label: r.display_name,
        lat: Number(r.lat),
        lng: Number(r.lon),
      }));
    } catch {
      return reply
        .code(502)
        .send({ error: 'خدمة البحث عن العناوين غير متاحة الآن، حددي الموقع على الخريطة' });
    }
  });

  // المسار الفعلي على الطرق
  app.get('/route', { preHandler: [authenticate] }, async (req, reply) => {
    const p = req.query as Record<string, string>;
    const fromLat = Number(p.fromLat);
    const fromLng = Number(p.fromLng);
    const toLat = Number(p.toLat);
    const toLng = Number(p.toLng);
    if (![fromLat, fromLng, toLat, toLng].every(Number.isFinite)) {
      return reply.code(400).send({ error: 'إحداثيات غير صالحة' });
    }
    return roadRoute(fromLat, fromLng, toLat, toLng);
  });
}
