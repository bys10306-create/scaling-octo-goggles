import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { connectSocket, disconnectSocket, getSocket } from '../socket';
import {
  ACTIVE_STATUSES,
  formatIqd,
  RIDE_STATUS_LABELS,
  type DriverProfile,
  type Ride,
} from '../types';

const VERIFICATION_LABELS = {
  pending: '⏳ حسابك قيد المراجعة من الإدارة',
  approved: '✅ حسابك موثّق',
  rejected: '❌ تم رفض التوثيق، عدّلي بياناتك وأعيدي الإرسال',
} as const;

export default function DriverHome() {
  const { user, driverProfile, refresh, signOut } = useAuth();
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

  const watchRef = useRef<number | null>(null);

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
        const active = rows.find((r) => ACTIVE_STATUSES.includes(r.status));
        if (active) setActiveRide(active);
      })
      .catch(() => {});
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
      if (r.status === 'completed' || r.status === 'cancelled') await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  const approved = profile?.verificationStatus === 'approved';

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-800">لوحة السائقة 🚗</h1>
          <p className="text-xs text-slate-500">{user?.name ?? user?.phone} · حساب سائقة</p>
        </div>
        <button
          onClick={() => {
            signOut();
            navigate('/login');
          }}
          className="text-sm text-slate-500 hover:text-slate-700"
        >
          خروج
        </button>
      </header>

      <button
        onClick={() => navigate('/driver/lines')}
        className="rounded-2xl bg-white p-3 text-sm font-semibold text-violet-700 shadow-sm transition hover:bg-violet-50"
      >
        🚌 إدارة خطوط النقل الشهري
      </button>

      {profile && (
        <div
          className={`rounded-2xl p-3 text-sm ${
            profile.verificationStatus === 'approved'
              ? 'bg-emerald-50 text-emerald-800'
              : profile.verificationStatus === 'rejected'
                ? 'bg-red-50 text-red-700'
                : 'bg-amber-50 text-amber-800'
          }`}
        >
          {VERIFICATION_LABELS[profile.verificationStatus]}
        </div>
      )}

      {!approved && (
        <form onSubmit={saveProfile} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-bold text-slate-800">بيانات السيارة والرخصة</h2>
          <input
            value={vehicleModel}
            onChange={(e) => setVehicleModel(e.target.value)}
            placeholder="نوع السيارة (مثال: تويوتا كورولا)"
            className="w-full rounded-xl border border-slate-300 px-4 py-2.5 outline-none focus:border-rose-500"
          />
          <input
            value={vehicleColor}
            onChange={(e) => setVehicleColor(e.target.value)}
            placeholder="لون السيارة"
            className="w-full rounded-xl border border-slate-300 px-4 py-2.5 outline-none focus:border-rose-500"
          />
          <input
            dir="ltr"
            value={plateNo}
            onChange={(e) => setPlateNo(e.target.value)}
            placeholder="رقم اللوحة"
            className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-center outline-none focus:border-rose-500"
          />
          <input
            dir="ltr"
            value={licenseNo}
            onChange={(e) => setLicenseNo(e.target.value)}
            placeholder="رقم رخصة القيادة"
            className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-center outline-none focus:border-rose-500"
          />
          <button
            disabled={busy || !vehicleModel || !plateNo}
            className="w-full rounded-xl bg-rose-600 py-2.5 font-bold text-white disabled:opacity-50"
          >
            {busy ? '...' : 'إرسال للتوثيق'}
          </button>
        </form>
      )}

      {approved && profile && (
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="text-sm text-slate-600">
              <p>
                🚗 {profile.vehicleModel} · {profile.vehicleColor}
              </p>
              <p className="text-xs text-slate-400" dir="ltr">
                {profile.plateNo}
              </p>
            </div>
            <button
              onClick={toggleAvailability}
              className={`rounded-xl px-4 py-2 text-sm font-bold ${
                profile.isAvailable ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
              }`}
            >
              {profile.isAvailable ? 'متاحة الآن' : 'غير متاحة'}
            </button>
          </div>
        </div>
      )}

      {approved && activeRide && (
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-800">{RIDE_STATUS_LABELS[activeRide.status]}</h2>
            <span className="text-sm font-bold text-rose-600">{formatIqd(activeRide.fareIqd)}</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            المسافة: {activeRide.distanceKm} كم · الدفع نقداً من العميلة
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {activeRide.status === 'accepted' && (
              <button
                onClick={() => updateStatus('arrived')}
                disabled={busy}
                className="col-span-2 rounded-xl bg-blue-600 py-2.5 font-bold text-white disabled:opacity-50"
              >
                وصلت لمكان الانطلاق
              </button>
            )}
            {activeRide.status === 'arrived' && (
              <button
                onClick={() => updateStatus('started')}
                disabled={busy}
                className="col-span-2 rounded-xl bg-emerald-600 py-2.5 font-bold text-white disabled:opacity-50"
              >
                بدء الرحلة
              </button>
            )}
            {activeRide.status === 'started' && (
              <button
                onClick={() => updateStatus('completed')}
                disabled={busy}
                className="col-span-2 rounded-xl bg-rose-600 py-2.5 font-bold text-white disabled:opacity-50"
              >
                إنهاء الرحلة
              </button>
            )}
            <button
              onClick={() => updateStatus('cancelled')}
              disabled={busy}
              className="col-span-2 rounded-xl border border-red-200 py-2 text-sm text-red-600 hover:bg-red-50"
            >
              إلغاء الرحلة
            </button>
          </div>
        </div>
      )}

      {approved && !activeRide && (
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-bold text-slate-800">طلبات قريبة</h2>
          {openRides.length === 0 ? (
            <p className="text-sm text-slate-400">لا توجد طلبات حالياً، ابقي متاحة ليصلك الطلب فوراً.</p>
          ) : (
            <ul className="space-y-2">
              {openRides.map((r) => (
                <li key={r.id} className="rounded-xl border border-slate-100 p-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-600">
                      {r.distanceKm} كم · {formatIqd(r.fareIqd)}
                    </span>
                    <button
                      onClick={() => acceptRide(r.id)}
                      disabled={busy || !profile?.isAvailable}
                      className="rounded-lg bg-rose-600 px-4 py-1.5 text-sm font-bold text-white disabled:opacity-50"
                    >
                      قبول
                    </button>
                  </div>
                  {!profile?.isAvailable && (
                    <p className="mt-1 text-xs text-amber-600">فعّلي الاتاحة أولاً لقبول الطلبات</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {error && <p className="text-center text-sm text-red-600">{error}</p>}
    </div>
  );
}
