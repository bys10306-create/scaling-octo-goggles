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
  shareToken: string | null;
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

// ─── خطوط النقل الشهري ───────────────────────────────────────────────

export type LineAudience = 'students' | 'employees' | 'both';

export type LineStop = {
  id: string;
  lineId: string;
  sortOrder: number;
  label: string | null;
  lat: number;
  lng: number;
};

export type TransportLine = {
  id: string;
  driverId: string;
  title: string;
  audience: LineAudience;
  description: string | null;
  capacity: number;
  monthlyFeeIqd: number;
  departureTime: string;
  days: string;
  status: 'active' | 'suspended';
  createdAt: string;
};

export type LineWithSeats = TransportLine & {
  month: string;
  stops: LineStop[];
  seatsTaken: number;
  seatsLeft: number;
};

export type LineSubscription = {
  id: string;
  lineId: string;
  customerId: string;
  month: string;
  status: 'active' | 'cancelled';
  paymentStatus: 'unpaid' | 'paid';
  createdAt: string;
};

export type MySubscription = LineSubscription & {
  lineTitle: string;
  lineTime: string;
  lineFee: number;
};

export const LINE_AUDIENCE_LABELS: Record<LineAudience, string> = {
  students: 'طالبات',
  employees: 'موظفات',
  both: 'طالبات وموظفات',
};

export function formatMonth(month: string): string {
  const date = new Date(`${month}-01T00:00:00`);
  if (Number.isNaN(date.getTime())) return month;
  return date.toLocaleDateString('ar-IQ', { month: 'long', year: 'numeric' });
}

// ─── الأمان ──────────────────────────────────────────────────────────

export type DriverDocument = {
  id: string;
  userId: string;
  type: 'license' | 'vehicle_registration' | 'id_card';
  filePath: string;
  mimeType: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
};

export const DOC_LABELS: Record<DriverDocument['type'], string> = {
  license: 'رخصة القيادة',
  vehicle_registration: 'استمارة السيارة',
  id_card: 'الهوية / سيلفي',
};

export const DOC_TYPES: DriverDocument['type'][] = ['license', 'vehicle_registration', 'id_card'];

export type SosEvent = {
  id: string;
  rideId: string | null;
  userId: string;
  lat: number | null;
  lng: number | null;
  status: 'open' | 'handled';
  createdAt: string;
  reporterPhone: string;
  rideStatus: string | null;
  pickupLat: number | null;
  pickupLng: number | null;
};

export type ReportItem = {
  id: string;
  rideId: string | null;
  reason: string;
  details: string | null;
  status: 'open' | 'resolved';
  createdAt: string;
  reporterPhone: string;
  targetUserId: string;
  targetPhone: string;
  targetStatus: string;
};

export const REPORT_REASONS = [
  'سلوك غير لائق',
  'تحرش أو مضايقة',
  'عدم الالتزام بالمسار',
  'محاولة احتيال مالي',
  'مشكلة أخرى',
];

export type TrackInfo = {
  status: RideStatus;
  pickup: { lat: number; lng: number };
  dropoff: { lat: number; lng: number };
  driverPos: { lat: number; lng: number } | null;
  vehicle: { model: string | null; color: string | null; plate: string | null } | null;
  fareIqd: number;
  createdAt: string;
};

export type RouteInfo = {
  distanceKm: number;
  durationMin: number;
  geometry: [number, number][];
};

export type GeoSearchResult = {
  label: string;
  lat: number;
  lng: number;
};
