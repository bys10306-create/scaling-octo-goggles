import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  phone: text('phone').notNull().unique(),
  name: text('name'),
  role: text('role', { enum: ['customer', 'driver', 'admin'] }).notNull().default('customer'),
  status: text('status', { enum: ['active', 'suspended'] }).notNull().default('active'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

export const otpCodes = sqliteTable('otp_codes', {
  id: text('id').primaryKey(),
  phone: text('phone').notNull(),
  code: text('code').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  usedAt: integer('used_at', { mode: 'timestamp_ms' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

export const driverProfiles = sqliteTable('driver_profiles', {
  userId: text('user_id').primaryKey().references(() => users.id),
  licenseNo: text('license_no'),
  vehicleModel: text('vehicle_model'),
  vehicleColor: text('vehicle_color'),
  plateNo: text('plate_no'),
  verificationStatus: text('verification_status', { enum: ['pending', 'approved', 'rejected'] })
    .notNull()
    .default('pending'),
  isAvailable: integer('is_available', { mode: 'boolean' }).notNull().default(false),
  lastLat: real('last_lat'),
  lastLng: real('last_lng'),
});

export const rides = sqliteTable('rides', {
  id: text('id').primaryKey(),
  customerId: text('customer_id').notNull().references(() => users.id),
  driverId: text('driver_id').references(() => users.id),
  pickupLat: real('pickup_lat').notNull(),
  pickupLng: real('pickup_lng').notNull(),
  pickupLabel: text('pickup_label'),
  dropoffLat: real('dropoff_lat').notNull(),
  dropoffLng: real('dropoff_lng').notNull(),
  dropoffLabel: text('dropoff_label'),
  distanceKm: real('distance_km').notNull(),
  fareIqd: integer('fare_iqd').notNull(),
  status: text('status', {
    enum: ['requested', 'accepted', 'arrived', 'started', 'completed', 'cancelled'],
  })
    .notNull()
    .default('requested'),
  cancelReason: text('cancel_reason'),
  shareToken: text('share_token').unique(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  acceptedAt: integer('accepted_at', { mode: 'timestamp_ms' }),
  startedAt: integer('started_at', { mode: 'timestamp_ms' }),
  completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
});

export const rideEvents = sqliteTable('ride_events', {
  id: text('id').primaryKey(),
  rideId: text('ride_id').notNull().references(() => rides.id),
  status: text('status').notNull(),
  lat: real('lat'),
  lng: real('lng'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

// ─── خطوط النقل الشهري ───────────────────────────────────────────────

export const transportLines = sqliteTable('transport_lines', {
  id: text('id').primaryKey(),
  driverId: text('driver_id').notNull().references(() => users.id),
  title: text('title').notNull(),
  audience: text('audience', { enum: ['students', 'employees', 'both'] }).notNull().default('both'),
  description: text('description'),
  capacity: integer('capacity').notNull().default(4),
  monthlyFeeIqd: integer('monthly_fee_iqd').notNull(),
  departureTime: text('departure_time').notNull(), // "07:30"
  days: text('days').notNull().default('الأحد - الخميس'),
  status: text('status', { enum: ['active', 'suspended'] }).notNull().default('active'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

export const lineStops = sqliteTable('line_stops', {
  id: text('id').primaryKey(),
  lineId: text('line_id').notNull().references(() => transportLines.id),
  sortOrder: integer('sort_order').notNull(),
  label: text('label'),
  lat: real('lat').notNull(),
  lng: real('lng').notNull(),
});

export const lineSubscriptions = sqliteTable('line_subscriptions', {
  id: text('id').primaryKey(),
  lineId: text('line_id').notNull().references(() => transportLines.id),
  customerId: text('customer_id').notNull().references(() => users.id),
  month: text('month').notNull(), // 'YYYY-MM'
  status: text('status', { enum: ['active', 'cancelled'] }).notNull().default('active'),
  paymentStatus: text('payment_status', { enum: ['unpaid', 'paid'] }).notNull().default('unpaid'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

// ─── الأمان: المستندات، الاستغاثة، البلاغات ─────────────────────────

export const documents = sqliteTable('documents', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  type: text('type', { enum: ['license', 'vehicle_registration', 'id_card'] }).notNull(),
  filePath: text('file_path').notNull(),
  mimeType: text('mime_type').notNull(),
  status: text('status', { enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

export const sosEvents = sqliteTable('sos_events', {
  id: text('id').primaryKey(),
  rideId: text('ride_id').references(() => rides.id),
  userId: text('user_id').notNull().references(() => users.id),
  lat: real('lat'),
  lng: real('lng'),
  status: text('status', { enum: ['open', 'handled'] }).notNull().default('open'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

export const reports = sqliteTable('reports', {
  id: text('id').primaryKey(),
  reporterId: text('reporter_id').notNull().references(() => users.id),
  targetUserId: text('target_user_id').notNull().references(() => users.id),
  rideId: text('ride_id').references(() => rides.id),
  reason: text('reason').notNull(),
  details: text('details'),
  status: text('status', { enum: ['open', 'resolved'] }).notNull().default('open'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});

export const ratings = sqliteTable('ratings', {
  id: text('id').primaryKey(),
  rideId: text('ride_id').notNull().references(() => rides.id),
  raterId: text('rater_id').notNull().references(() => users.id),
  rateeId: text('ratee_id').notNull().references(() => users.id),
  stars: integer('stars').notNull(),
  comment: text('comment'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});
