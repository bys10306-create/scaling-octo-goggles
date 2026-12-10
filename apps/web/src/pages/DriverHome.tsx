import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, getToken } from '../api';
import { useAuth } from '../auth';
import { BrandHeader, GoldButton } from '../components/BrandHeader';
import { MapView } from '../components/MapView';
import { alertUser, ensureNotificationPermission } from '../lib/notify';
import { connectSocket, disconnectSocket, getSocket } from '../socket';
import {
  ACTIVE_STATUSES,
  DOC_LABELS,
  DOC_TYPES,
  formatIqd,
  REPORT_REASONS,
  RIDE_STATUS_LABELS,
  type DriverDocument,
  type DriverProfile,
  type Ride,
  type RouteInfo,
} from '../types';

const VERIFICATION_LABELS = {
  pending: '⏳ حسابك قيد المراجعة من الإدارة',
  approved: '✅ حسابك موثّق',
  rejected: '❌ تم رفض التوثيق، عدّلي بياناتك وأعيدي الإرسال',
} as const;

export default function DriverHome() {
  const { user, driverProfile, refresh } = useAuth();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<DriverProfile | null>(driverProfile);
  const [openRides, setOpenRides] = useState<Ride[]>([]);
  const [activeRide, setActiveRide] = useState<Ride | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleColor, setVehicleColor] = useState('');
  const [plateNo, setPlateNo] = useState('');
  const [licenseNo, setLicenseNo] = useState('');

  const [docs, setDocs] = useState<DriverDocument[]>([]);
  const [sosConfirm, setSosConfirm] = useState(false);
  const [sosSent, setSosSent] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [reportDone, setReportDone] = useState(false);
  const [history, setHistory] = useState<Ride[]>([]);
  const [lastCompleted, setLastCompleted] = useState<Ride | null>(null);
  const [stars, setStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingDone, setRatingDone] = useState(false);
  const [notifyOn, setNotifyOn] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted',
  );

  const watchRef = useRef<number | null>(null);
  const [rideRoute, setRideRoute] = useState<RouteInfo | null>(null);

  useEffect(() => {
    if (!activeRide) {
      setRideRoute(null);
      return;
    }
    let alive = true;
    api<RouteInfo>(
      `/geo/route?fromLat=${activeRide.pickupLat}&fromLng=${activeRide.pickupLng}&toLat=${activeRide.dropoffLat}&toLng=${activeRide.dropoffLng}`,
    )
      .then((r) => {
        if (alive) setRideRoute(r);
      })
      .catch(() => {
        if (alive) setRideRoute(null);
      });
    return () => {
      alive = false;
    };
  }, [activeRide?.id]);

  useEffect(() => {
    setProfile(driverProfile);
    if (driverProfile) {
      setVehicleModel(driverProfile.vehicleModel ?? '');
      setVehicleColor(driverProfile.vehicleColor ?? '');
      setPlateNo(driverProfile.plateNo ?? '');
      setLicenseNo(driverProfile.licenseNo ?? '');
    }
  }, [driverProfile]);

  // الاتصال اللحظي
  useEffect(() => {
    const socket = connectSocket();
    socket.on('ride:requested', (r: Ride) => {
      setOpenRides((prev) => (prev.some((x) => x.id === r.id) ? prev : [r, ...prev]));
      alertUser('طلب رحلة جديد 🚕', 'يوجد طلب قريب منك، افتحي التطبيق لقبوله');
    });
    socket.on('ride:taken', ({ id }: { id: string }) => {
      setOpenRides((prev) => prev.filter((r) => r.id !== id));
    });
    socket.on('ride:updated', (r: Ride) => {
      setActiveRide((prev) => {
        if (prev && prev.id === r.id) return r;
        if (!prev && r.driverId === user?.id && ACTIVE_STATUSES.includes(r.status)) return r;
        return prev;
      });
      setHistory((prev) =>
        prev.some((x) => x.id === r.id) ? prev.map((x) => (x.id === r.id ? r : x)) : [r, ...prev],
      );
      if (r.status === 'cancelled' && r.driverId === user?.id) {
        alertUser('أُلغيت الرحلة', 'العميلة ألغت الرحلة');
      }
    });
    return () => {
      disconnectSocket();
    };
  }, [user?.id]);

  // تحميل الرحلات المفتوحة والنشطة
  useEffect(() => {
    if (!profile) return;
    if (profile.verificationStatus === 'approved') {
      api<Ride[]>('/rides/open').then(setOpenRides).catch(() => {});
    }
    api<Ride[]>('/rides/mine')
      .then((rows) => {
        setHistory(rows);
        const active = rows.find((r) => ACTIVE_STATUSES.includes(r.status));
        if (active) setActiveRide(active);
      })
      .catch(() => {});
    api<DriverDocument[]>('/documents/mine').then(setDocs).catch(() => {});
  }, [profile?.userId, profile?.verificationStatus]);

  // إرسال موقع السائقة أثناء الرحلة النشطة
  useEffect(() => {
    const socket = getSocket();
    const shouldWatch =
      socket && activeRide && ['accepted', 'arrived', 'started'].includes(activeRide.status);

    if (!shouldWatch) {
      if (watchRef.current !== null) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
      return;
    }

    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => socket.emit('driver:location', { lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000 },
    );

    return () => {
      if (watchRef.current !== null) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
    };
  }, [activeRide?.id, activeRide?.status]);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const p = await api<DriverProfile>('/drivers/profile', {
        method: 'POST',
        body: { vehicleModel, vehicleColor, plateNo, licenseNo },
      });
      setProfile(p);
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function toggleAvailability() {
    if (!profile) return;
    setError('');
    try {
      const p = await api<DriverProfile>('/drivers/availability', {
        method: 'POST',
        body: { available: !profile.isAvailable },
      });
      setProfile(p);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function acceptRide(id: string) {
    setBusy(true);
    setError('');
    try {
      const r = await api<Ride>(`/rides/${id}/accept`, { method: 'POST' });
      setActiveRide(r);
      setOpenRides((prev) => prev.filter((x) => x.id !== id));
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function updateStatus(status: 'arrived' | 'started' | 'completed' | 'cancelled') {
    if (!activeRide) return;
    setBusy(true);
    setError('');
    try {
      const r = await api<Ride>(`/rides/${activeRide.id}/status`, {
        method: 'POST',
        body: { status, reason: status === 'cancelled' ? 'ألغت السائقة الرحلة' : undefined },
      });
      setActiveRide(ACTIVE_STATUSES.includes(r.status) ? r : null);
      if (r.status === 'completed') {
        setLastCompleted(r);
        setRatingDone(false);
        setStars(5);
        setRatingComment('');
      }
      if (r.status === 'completed' || r.status === 'cancelled') {
        setSosConfirm(false);
        setSosSent(false);
        setReportOpen(false);
        setReportDone(false);
        await refresh();
      }
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function uploadDoc(type: DriverDocument['type'], file: File) {
    setError('');
    try {
      const form = new FormData();
      form.append('type', type);
      form.append('file', file);
      const res = await fetch('/api/documents', {
        method: 'POST',
        headers: { Authorization: `Bearer ${getToken()}` },
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error ?? 'فشل رفع المستند');
      setDocs(await api<DriverDocument[]>('/documents/mine'));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function currentPosition(): Promise<{ lat?: number; lng?: number }> {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve({});
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => resolve({}),
        { timeout: 5000 },
      );
    });
  }

  async function sendSos() {
    if (!activeRide) return;
    setError('');
    try {
      const pos = await currentPosition();
      await api('/safety/sos', { method: 'POST', body: { rideId: activeRide.id, ...pos } });
      setSosConfirm(false);
      setSosSent(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function sendReport() {
    if (!activeRide) return;
    setError('');
    try {
      await api('/safety/reports', {
        method: 'POST',
        body: {
          targetUserId: activeRide.customerId,
          rideId: activeRide.id,
          reason: reportReason,
          details: reportDetails,
        },
      });
      setReportOpen(false);
      setReportDone(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function submitRating() {
    if (!lastCompleted) return;
    setError('');
    try {
      await api('/ratings', {
        method: 'POST',
        body: { rideId: lastCompleted.id, stars, comment: ratingComment },
      });
      setRatingDone(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const pastRides = history.filter((r) => !ACTIVE_STATUSES.includes(r.status));

  const approved = profile?.verificationStatus === 'approved';
  const inputClass =
    'w-full rounded-xl border border-[#e5dec9] bg-ivory px-4 py-2.5 text-charcoal outline-none transition focus:border-gold';

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col gap-4 p-4 pb-8 md:max-w-2xl">
      <BrandHeader
        roleLabel="حساب سائقة"
        right={
          !notifyOn && typeof Notification !== 'undefined' ? (
            <button
              onClick={async () => setNotifyOn(await ensureNotificationPermission())}
              title="تفعيل الإشعارات"
              className="rounded-lg border border-gold/40 bg-champagne px-2 py-1 text-[11px] font-bold text-gold-deep"
            >
              🔔
            </button>
          ) : undefined
        }
      />

      <button
        onClick={() => navigate('/driver/lines')}
        className="flex items-center justify-between rounded-2xl border border-gold/30 bg-gradient-to-l from-champagne to-white p-4 shadow-gold-card transition hover:from-champagne/80"
      >
        <span className="flex items-center gap-2 text-sm font-bold text-gold-deep">
          <span className="text-lg">🚌</span> إدارة خطوط النقل الشهري
        </span>
        <span className="text-gold-dark">←</span>
      </button>

      {profile && (
        <div
          className={`rounded-2xl border p-3 text-sm font-semibold ${
            profile.verificationStatus === 'approved'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : profile.verificationStatus === 'rejected'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-gold/30 bg-champagne text-gold-deep'
          }`}
        >
          {VERIFICATION_LABELS[profile.verificationStatus]}
        </div>
      )}

      {!approved && (
        <form onSubmit={saveProfile} className="space-y-3 rounded-3xl border border-gold/20 bg-white p-4 shadow-gold-card">
          <h2 className="font-display font-extrabold text-charcoal">بيانات السيارة والرخصة</h2>
          <input value={vehicleModel} onChange={(e) => setVehicleModel(e.target.value)} placeholder="نوع السيارة (مثال: تويوتا كورولا)" className={inputClass} />
          <input value={vehicleColor} onChange={(e) => setVehicleColor(e.target.value)} placeholder="لون السيارة" className={inputClass} />
          <input dir="ltr" value={plateNo} onChange={(e) => setPlateNo(e.target.value)} placeholder="رقم اللوحة" className={`${inputClass} text-center`} />
          <input dir="ltr" value={licenseNo} onChange={(e) => setLicenseNo(e.target.value)} placeholder="رقم رخصة القيادة" className={`${inputClass} text-center`} />
          <div className="space-y-2 rounded-xl border border-gold/25 bg-ivory p-3">
            <p className="text-sm font-bold text-charcoal">المستندات (صور واضحة)</p>
            {DOC_TYPES.map((type) => {
              const doc = docs.find((d) => d.type === type);
              return (
                <div key={type} className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-charcoal">{DOC_LABELS[type]}</span>
                  <span className="flex items-center gap-2">
                    {doc && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                          doc.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-700'
                            : doc.status === 'rejected'
                              ? 'bg-red-50 text-red-600'
                              : 'bg-champagne text-gold-deep'
                        }`}
                      >
                        {doc.status === 'approved' ? 'مقبول' : doc.status === 'rejected' ? 'مرفوض' : 'قيد المراجعة'}
                      </span>
                    )}
                    <label className="cursor-pointer rounded-lg border border-gold/40 bg-white px-3 py-1 text-xs font-bold text-gold-deep">
                      {doc ? 'تغيير' : 'رفع صورة'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void uploadDoc(type, f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </span>
                </div>
              );
            })}
            <p className="text-[11px] text-muted">JPG / PNG / WebP · بحد أقصى 5 ميغابايت</p>
          </div>

          <GoldButton type="submit" disabled={busy || !vehicleModel || !plateNo} className="w-full">
            {busy ? '...' : 'إرسال للتوثيق'}
          </GoldButton>
        </form>
      )}

      {approved && profile && (
        <div className="rounded-3xl border border-gold/20 bg-white p-4 shadow-gold-card">
          <div className="flex items-center justify-between">
            <div className="text-sm text-charcoal">
              <p className="font-semibold">
                🚗 {profile.vehicleModel} · {profile.vehicleColor}
              </p>
              <p className="text-xs text-muted" dir="ltr">
                {profile.plateNo}
              </p>
            </div>
            <button
              onClick={toggleAvailability}
              className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
                profile.isAvailable
                  ? 'bg-gradient-to-l from-gold to-gold-dark text-white shadow-gold-soft'
                  : 'border border-[#e5dec9] bg-ivory-warm text-muted'
              }`}
            >
              {profile.isAvailable ? 'متاحة الآن' : 'غير متاحة'}
            </button>
          </div>
        </div>
      )}

      {approved && activeRide && (
        <div className="rounded-3xl border border-gold/20 bg-white p-4 shadow-gold-card">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-extrabold text-charcoal">{RIDE_STATUS_LABELS[activeRide.status]}</h2>
            <span className="font-display text-sm font-black text-gold-dark">{formatIqd(activeRide.fareIqd)}</span>
          </div>
          <p className="mt-1 text-xs text-muted">المسافة: {activeRide.distanceKm} كم · الدفع نقداً من العميلة</p>
          <div className="mt-3 overflow-hidden rounded-xl border border-gold/20">
            <MapView
              pickup={{ lat: activeRide.pickupLat, lng: activeRide.pickupLng }}
              dropoff={{ lat: activeRide.dropoffLat, lng: activeRide.dropoffLng }}
              route={rideRoute?.geometry ?? null}
              className="h-44 w-full"
            />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${activeRide.pickupLat},${activeRide.pickupLng}&travelmode=driving`}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-gold/40 bg-champagne py-2 text-center text-xs font-bold text-gold-deep"
            >
              🧭 ملاحة إلى الانطلاق
            </a>
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${activeRide.dropoffLat},${activeRide.dropoffLng}&travelmode=driving`}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-gold/40 bg-champagne py-2 text-center text-xs font-bold text-gold-deep"
            >
              🧭 ملاحة إلى الوجهة
            </a>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {activeRide.status === 'accepted' && (
              <button onClick={() => updateStatus('arrived')} disabled={busy} className="col-span-2 rounded-xl bg-blue-600 py-2.5 font-bold text-white disabled:opacity-50">
                وصلت لمكان الانطلاق
              </button>
            )}
            {activeRide.status === 'arrived' && (
              <button onClick={() => updateStatus('started')} disabled={busy} className="col-span-2 rounded-xl bg-emerald-600 py-2.5 font-bold text-white disabled:opacity-50">
                بدء الرحلة
              </button>
            )}
            {activeRide.status === 'started' && (
              <GoldButton onClick={() => updateStatus('completed')} disabled={busy} className="col-span-2 py-2.5">
                إنهاء الرحلة
              </GoldButton>
            )}
            <button
              onClick={() => updateStatus('cancelled')}
              disabled={busy}
              className="col-span-2 rounded-xl border border-red-200 py-2 text-sm font-bold text-red-600 transition hover:bg-red-50"
            >
              إلغاء الرحلة
            </button>
          </div>

          <div className="mt-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setSosConfirm(true)}
                className="rounded-xl bg-red-600 py-2 text-sm font-bold text-white shadow-sm"
              >
                🆘 استغاثة
              </button>
              <button
                onClick={() => setReportOpen(true)}
                className="rounded-xl border border-rose-200 bg-white py-2 text-sm font-bold text-rose-600"
              >
                🚩 بلاغ
              </button>
            </div>

            {sosConfirm && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-center">
                <p className="text-sm font-bold text-red-700">إرسال نداء استغاثة للإدارة فورًا؟</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button onClick={sendSos} className="rounded-lg bg-red-600 py-1.5 text-sm font-bold text-white">
                    نعم، أرسلي
                  </button>
                  <button
                    onClick={() => setSosConfirm(false)}
                    className="rounded-lg border border-red-200 py-1.5 text-sm font-bold text-red-600"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}
            {sosSent && (
              <p className="text-center text-xs font-bold text-red-700">
                تم إرسال نداء الاستغاثة — الإدارة تتابع الآن.
              </p>
            )}

            {reportDone ? (
              <p className="text-center text-xs font-bold text-rose-700">تم إرسال البلاغ للإدارة.</p>
            ) : reportOpen ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="w-full rounded-lg border border-rose-200 bg-white px-2 py-1.5 text-sm"
                >
                  {REPORT_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <textarea
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="تفاصيل إضافية (اختياري)"
                  rows={2}
                  className="mt-2 w-full rounded-lg border border-rose-200 bg-white px-2 py-1.5 text-sm"
                />
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button onClick={sendReport} className="rounded-lg bg-rose-600 py-1.5 text-sm font-bold text-white">
                    إرسال البلاغ
                  </button>
                  <button
                    onClick={() => setReportOpen(false)}
                    className="rounded-lg border border-rose-200 py-1.5 text-sm font-bold text-rose-700"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {approved && lastCompleted && !ratingDone && (
        <div className="rounded-3xl border border-gold/30 bg-white p-4 shadow-gold-card">
          <p className="text-center text-sm font-bold text-charcoal">قيّمي العميلة</p>
          <div className="mt-1 flex justify-center gap-1 text-3xl" dir="ltr">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} onClick={() => setStars(n)} className={n <= stars ? 'text-gold' : 'text-[#d8d2c4]'}>
                ★
              </button>
            ))}
          </div>
          <textarea
            value={ratingComment}
            onChange={(e) => setRatingComment(e.target.value)}
            rows={2}
            placeholder="ملاحظة (اختياري)"
            className="mt-2 w-full rounded-lg border border-[#e5dec9] bg-ivory px-2 py-1.5 text-sm outline-none focus:border-gold"
          />
          <GoldButton onClick={submitRating} className="mt-2 w-full py-2 text-sm">
            إرسال التقييم
          </GoldButton>
        </div>
      )}
      {approved && lastCompleted && ratingDone && (
        <p className="text-center text-sm font-bold text-gold-dark">شكراً لتقييمك 💛</p>
      )}

      {approved && !activeRide && (
        <div className="rounded-3xl border border-gold/20 bg-white p-4 shadow-gold-card">
          <h2 className="mb-3 font-display font-extrabold text-charcoal">طلبات قريبة</h2>
          {openRides.length === 0 ? (
            <p className="text-sm text-muted">لا توجد طلبات حالياً، ابقي متاحة ليصلك الطلب فوراً.</p>
          ) : (
            <ul className="space-y-2">
              {openRides.map((r) => (
                <li key={r.id} className="rounded-xl border border-gold/20 bg-ivory p-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-charcoal">
                      {r.distanceKm} كم · {formatIqd(r.fareIqd)}
                    </span>
                    <button
                      onClick={() => acceptRide(r.id)}
                      disabled={busy || !profile?.isAvailable}
                      className="rounded-lg bg-gradient-to-l from-gold to-gold-dark px-4 py-1.5 text-sm font-bold text-white shadow-gold-soft disabled:opacity-50"
                    >
                      قبول
                    </button>
                  </div>
                  {!profile?.isAvailable && (
                    <p className="mt-1 text-xs font-semibold text-gold-deep">فعّلي الاتاحة أولاً لقبول الطلبات</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <details className="rounded-3xl border border-gold/20 bg-white p-4 shadow-gold-card">
        <summary className="cursor-pointer font-display font-extrabold text-charcoal">
          🧾 سجل رحلاتي ({pastRides.length})
        </summary>
        {pastRides.length === 0 ? (
          <p className="mt-3 text-sm text-muted">لا توجد رحلات سابقة.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {pastRides.slice(0, 10).map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between rounded-xl border border-gold/15 bg-ivory px-3 py-2 text-xs"
              >
                <span className="font-bold text-charcoal">{RIDE_STATUS_LABELS[r.status]}</span>
                <span className="text-muted">
                  {r.distanceKm} كم · {formatIqd(r.fareIqd)} · {new Date(r.createdAt).toLocaleDateString('ar-IQ')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </details>

      {error && <p className="text-center text-sm font-semibold text-red-600">{error}</p>}
    </div>
  );
}
