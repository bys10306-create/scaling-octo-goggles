import { haversineKm } from './geo.js';

export type RouteInfo = {
  distanceKm: number;
  durationMin: number;
  geometry: [number, number][]; // [lat, lng]
};

// خوادم توجيه OSM عامة (مجانية) - نجربها بالتوازي ونأخذ أول نجاح
const OSRM_ENDPOINTS = [
  'https://router.project-osrm.org/route/v1/driving',
  'https://routing.openstreetmap.de/routed-car/route/v1/driving',
];

async function tryOsmRoute(url: string): Promise<RouteInfo | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[];
    };
    const route = data.routes?.[0];
    if (!route) return null;
    return {
      distanceKm: Math.round(route.distance / 10) / 100,
      durationMin: Math.max(1, Math.round(route.duration / 60)),
      geometry: route.geometry.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]),
    };
  } catch {
    return null;
  }
}

/**
 * المسار الفعلي على الطرق عبر خوادم OSRM العامة.
 * عند تعذر الجميع يعود لخط مستقيم بين النقطتين.
 */
export async function roadRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): Promise<RouteInfo> {
  const path = `${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;
  const results = await Promise.all(OSRM_ENDPOINTS.map((endpoint) => tryOsmRoute(`${endpoint}/${path}`)));
  const route = results.find((r): r is RouteInfo => r !== null);
  if (route) return route;

  const distanceKm = Math.round(haversineKm(fromLat, fromLng, toLat, toLng) * 100) / 100;
  return {
    distanceKm,
    durationMin: Math.max(1, Math.round((distanceKm / 40) * 60)),
    geometry: [
      [fromLat, fromLng],
      [toLat, toLng],
    ],
  };
}
