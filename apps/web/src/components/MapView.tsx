import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { BASRA_CENTER } from '../types';

type LatLng = { lat: number; lng: number };

type Props = {
  pickup?: LatLng | null;
  dropoff?: LatLng | null;
  driver?: LatLng | null;
  stops?: { lat: number; lng: number; label?: string | null }[];
  route?: [number, number][] | null;
  onMapClick?: (lat: number, lng: number) => void;
  className?: string;
};

const LABELS = { pickup: 'الانطلاق', dropoff: 'الوجهة', driver: 'السائقة' } as const;
const COLORS = { pickup: '#16a34a', dropoff: '#dc2626', driver: '#2563eb' } as const;

export function MapView({ pickup, dropoff, driver, stops, route, onMapClick, className }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const clickRef = useRef(onMapClick);
  clickRef.current = onMapClick;
  const markersRef = useRef<Partial<Record<'pickup' | 'dropoff' | 'driver', L.CircleMarker>>>({});
  const stopMarkersRef = useRef<L.CircleMarker[]>([]);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const stopsRef = useRef(stops);
  stopsRef.current = stops;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current).setView(BASRA_CENTER, 13);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => clickRef.current?.(e.latlng.lat, e.latlng.lng));
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = {};
      routeLineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const setMarker = (key: 'pickup' | 'dropoff' | 'driver', pos: LatLng | null | undefined) => {
      const existing = markersRef.current[key];
      if (!pos) {
        if (existing) {
          existing.remove();
          delete markersRef.current[key];
        }
        return;
      }
      if (existing) {
        existing.setLatLng([pos.lat, pos.lng]);
      } else {
        markersRef.current[key] = L.circleMarker([pos.lat, pos.lng], {
          radius: 10,
          color: COLORS[key],
          fillColor: COLORS[key],
          fillOpacity: 0.7,
        })
          .addTo(map)
          .bindTooltip(LABELS[key]);
      }
    };

    setMarker('pickup', pickup);
    setMarker('dropoff', dropoff);
    setMarker('driver', driver);
  }, [pickup, dropoff, driver]);

  // خط السير
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (routeLineRef.current) {
      routeLineRef.current.remove();
      routeLineRef.current = null;
    }
    if (route && route.length > 1) {
      routeLineRef.current = L.polyline(route, {
        color: '#c59b27',
        weight: 4,
        opacity: 0.85,
        dashArray: '6 8',
      }).addTo(map);
      map.fitBounds(L.latLngBounds(route), { padding: [24, 24] });
    }
  }, [route]);

  // محطات خط النقل الشهري
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    stopMarkersRef.current.forEach((m) => m.remove());
    stopMarkersRef.current = (stopsRef.current ?? []).map((s, i) =>
      L.circleMarker([s.lat, s.lng], {
        radius: 8,
        color: '#7c3aed',
        fillColor: '#7c3aed',
        fillOpacity: 0.8,
      })
        .addTo(map)
        .bindTooltip(`محطة ${i + 1}${s.label ? `: ${s.label}` : ''}`),
    );
  }, [stops]);

  return <div ref={containerRef} className={className ?? 'h-72 w-full rounded-xl'} />;
}
