import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { MapView } from '../components/MapView';
import { connectSocket, disconnectSocket } from '../socket';
import {
  ACTIVE_STATUSES,
  estimateFare,
  formatIqd,
  haversineKm,
  RIDE_STATUS_LABELS,
  type Ride,
} from '../types';

type LatLng = { lat: number; lng: number };

export default function CustomerHome() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [pickup, setPickup] = useState<LatLng | null>(null);
  const [dropoff, setDropoff] = useState<LatLng | null>(null);
  const [picker, setPicker] = useState<'pickup' | 'dropoff'>('pickup');
  const [ride, setRide] = useState<Ride | null>(null);
  const [driverPos, setDriverPos] = useState<LatLng | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Ride[]>('/rides/mine')
      .then((rows) => {
        const active = rows.find((r) => ACTIVE_STATUSES.includes(r.status));
        if (active) setRide(active);
      })
      .catch(() => {});

    const socket = connectSocket();
    socket.on('ride:updated', (r: Ride) => {
      setRide((prev) => (!prev || prev.id === r.id || ACTIVE_STATUSES.includes(r.status) ? r : prev));
    });
    socket.on('driver:location', (data: { rideId: string; lat: number; lng: number }) => {
      setDriverPos({ lat: data.lat, lng: data.lng });
    });
    return () => {
      disconnectSocket();
    };
  }, []);

  const estimate = useMemo(() => {
    if (!pickup || !dropoff) return null;
    const km = haversineKm(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng);
    return { km: Math.round(km * 100) / 100, fare: estimateFare(km) };
  }, [pickup, dropoff]);

  function handleMapClick(lat: number, lng: number) {
    if (ride) return;
    if (picker === 'pickup') {
      setPickup({ lat, lng });
      setPicker('dropoff');
    } else {
      setDropoff({ lat, lng });
      setPicker('pickup');
    }
  }

  function locateMe() {
    if (!navigator.geolocation) {
      setError('المتصفح لا يدعم تحديد الموقع');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPickup({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setPicker('dropoff');
      },
      () => setError('تعذر تحديد موقعك، حدديه على الخريطة'),
    );
  }

  async function requestRide() {
    if (!pickup || !dropoff) return;
    setBusy(true);
    setError('');
    try {
      const r = await api<Ride>('/rides', { method: 'POST', body: { pickup, dropoff } });
      setRide(r);
      setDriverPos(null);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function cancelRide() {
    if (!ride) return;
    setError('');
    try {
      const r = await api<Ride>(`/rides/${ride.id}/status`, {
        method: 'POST',
        body: { status: 'cancelled', reason: 'ألغت العميلة الرحلة' },
      });
      setRide(r);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function resetRide() {
    setRide(null);
    setPickup(null);
    setDropoff(null);
    setDriverPos(null);
    setPicker('pickup');
  }

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-800">تكسي نسائي</h1>
          <p className="text-xs text-slate-500">أهلاً {user?.name ?? user?.phone} · حساب عميلة</p>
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
        onClick={() => navigate('/customer/lines')}
        className="rounded-2xl bg-white p-3 text-sm font-semibold text-violet-700 shadow-sm transition hover:bg-violet-50"
      >
        🚌 النقل الشهري للطالبات والموظفات
      </button>

      <MapView
        pickup={pickup}
        dropoff={dropoff}
        driver={driverPos}
        onMapClick={handleMapClick}
        className="h-72 w-full rounded-2xl"
      />

      {!ride && (
        <>
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-600">
              {picker === 'pickup'
                ? '📍 اضغطي على الخريطة لتحديد مكان انطلاقك'
                : '🎯 الآن حددي وجهتك على الخريطة'}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-emerald-50 p-2 text-emerald-800">
                الانطلاق: {pickup ? `${pickup.lat.toFixed(4)}, ${pickup.lng.toFixed(4)}` : 'غير محدد'}
              </div>
              <div className="rounded-xl bg-red-50 p-2 text-red-800">
                الوجهة: {dropoff ? `${dropoff.lat.toFixed(4)}, ${dropoff.lng.toFixed(4)}` : 'غير محدد'}
              </div>
            </div>
            <button
              onClick={locateMe}
              className="mt-3 w-full rounded-xl border border-slate-200 py-2 text-sm text-slate-600 hover:bg-slate-50"
            >
              📍 استخدمي موقعي الحالي
            </button>
          </div>

          {estimate && (
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex justify-between text-sm text-slate-600">
                <span>المسافة التقديرية</span>
                <span>{estimate.km} كم</span>
              </div>
              <div className="mt-1 flex justify-between font-bold text-slate-800">
                <span>السعر التقديري</span>
                <span className="text-rose-600">{formatIqd(estimate.fare)}</span>
              </div>
              <p className="mt-1 text-xs text-slate-400">الدفع نقداً للسائقة</p>
              <button
                onClick={requestRide}
                disabled={busy}
                className="mt-3 w-full rounded-xl bg-rose-600 py-3 font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {busy ? '...' : 'طلب تاكسي 🚕'}
              </button>
            </div>
          )}
        </>
      )}

      {ride && (
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-800">{RIDE_STATUS_LABELS[ride.status]}</h2>
            <span className="text-sm font-bold text-rose-600">{formatIqd(ride.fareIqd)}</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            المسافة: {ride.distanceKm} كم · الدفع نقداً
          </p>
          {ACTIVE_STATUSES.includes(ride.status) ? (
            <button
              onClick={cancelRide}
              className="mt-3 w-full rounded-xl border border-red-200 py-2 text-sm text-red-600 hover:bg-red-50"
            >
              إلغاء الرحلة
            </button>
          ) : (
            <button
              onClick={resetRide}
              className="mt-3 w-full rounded-xl bg-rose-600 py-2 text-sm font-bold text-white"
            >
              رحلة جديدة
            </button>
          )}
        </div>
      )}

      {error && <p className="text-center text-sm text-red-600">{error}</p>}
    </div>
  );
}
