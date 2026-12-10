export type Role = 'customer' | 'driver' | 'admin';

export type User = {
  id: string;
  phone: string;
  name: string | null;
  role: Role;
  status: string;
};

export type DriverProfile = {
  userId: string;
  licenseNo: string | null;
  vehicleModel: string | null;
  vehicleColor: string | null;
  plateNo: string | null;
  verificationStatus: 'pending' | 'approved' | 'rejected';
  isAvailable: boolean;
  lastLat: number | null;
  lastLng: number | null;
};

export type RideStatus = 'requested' | 'accepted' | 'arrived' | 'started' | 'completed' | 'cancelled';

export type Ride = {
  id: string;
  customerId: string;
  driverId: string | null;
  pickupLat: number;
  pickupLng: number;
  pickupLabel: string | null;
  dropoffLat: number;
  dropoffLng: number;
  dropoffLabel: string | null;
  distanceKm: number;
  fareIqd: number;
  status: RideStatus;
  cancelReason: string | null;
  createdAt: string;
  acceptedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
};

export const RIDE_STATUS_LABELS: Record<RideStatus, string> = {
  requested: 'جاري البحث عن سائقة...',
  accepted: 'السائقة في الطريق إليك',
  arrived: 'السائقة وصلت مكان الانطلاق',
  started: 'الرحلة بدأت',
  completed: 'وصلتِ بسلامة',
  cancelled: 'أُلغيت الرحلة',
};

export const ACTIVE_STATUSES: RideStatus[] = ['requested', 'accepted', 'arrived', 'started'];

export const BASRA_CENTER: [number, number] = [30.5085, 47.7804];

export const BASE_FARE = 2000;
export const PER_KM = 500;

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function estimateFare(km: number): number {
  return Math.max(BASE_FARE, Math.round((BASE_FARE + PER_KM * km) / 250) * 250);
}

export function formatIqd(value: number): string {
  return `${value.toLocaleString('en-US')} د.ع`;
}
