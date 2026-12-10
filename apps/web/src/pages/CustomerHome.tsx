import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { BrandHeader, GoldButton } from '../components/BrandHeader';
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
    <div className="mx-auto flex min-h-full max-w-lg flex-col gap-4 p-4 pb-8">
      <BrandHeader roleLabel="حساب عميلة" />

      <div className="overflow-hidden rounded-[28px] bg-white shadow-gold-card">
        <MapView
          pickup={pickup}
          dropoff={dropoff}
          driver={driverPos}
          onMapClick={handleMapClick}
          className="h-64 w-full"
        />
      </div>

      <button
        onClick={() => navigate('/customer/lines')}
        className="flex items-center justify-between rounded-2xl border border-gold/30 bg-gradient-to-l from-champagne to-white p-4 shadow-gold-card transition hover:from-champagne/80"
      >
        <span className="flex items-center gap-2 text-sm font-bold text-gold-deep">
          <span className="text-lg">🚌</span> النقل الشهري للطالبات والموظفات
        </span>
        <span className="text-gold-dark">←</span>
      </button>

      {!ride && (
        <>
          <div className="rounded-3xl border border-gold/20 bg-white p-4 shadow-gold-card">
            <p className="text-sm font-semibold text-charcoal">
              {picker === 'pickup'
                ? '📍 اضغطي على الخريطة لتحديد مكان انطلاقك'
                : '🎯 الآن حددي وجهتك على الخريطة'}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2 font-semibold text-emerald-800">
                الانطلاق: {pickup ? `${pickup.lat.toFixed(4)}, ${pickup.lng.toFixed(4)}` : 'غير محدد'}
              </div>
              <div className="rounded-xl border border-red-200 bg-red-50 p-2 font-semibold text-red-800">
                الوجهة: {dropoff ? `${dropoff.lat.toFixed(4)}, ${dropoff.lng.toFixed(4)}` : 'غير محدد'}
              </div>
            </div>
            <button
              onClick={locateMe}
              className="mt-3 w-full rounded-xl border border-[#e5dec9] bg-ivory py-2 text-sm font-bold text-muted transition hover:border-gold/40 hover:text-charcoal"
            >
              📍 استخدمي موقعي الحالي
            </button>
          </div>

          {estimate && (
            <div className="rounded-3xl border border-gold/20 bg-white p-4 shadow-gold-card">
              <div className="flex justify-between text-sm text-muted">
                <span>المسافة التقديرية</span>
                <span>{estimate.km} كم</span>
              </div>
              <div className="mt-1 flex justify-between font-bold text-charcoal">
                <span>السعر التقديري</span>
                <span className="font-display text-gold-dark">{formatIqd(estimate.fare)}</span>
              </div>
              <p className="mt-1 text-xs text-muted/80">الدفع نقداً للسائقة</p>
              <GoldButton onClick={requestRide} disabled={busy} className="mt-3 w-full py-3">
                {busy ? '...' : 'طلب تاكسي 🚕'}
              </GoldButton>
            </div>
          )}
        </>
      )}

      {ride && (
        <div className="rounded-3xl border border-gold/20 bg-white p-4 shadow-gold-card">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-extrabold text-charcoal">{RIDE_STATUS_LABELS[ride.status]}</h2>
            <span className="font-display text-sm font-black text-gold-dark">{formatIqd(ride.fareIqd)}</span>
          </div>
          <p className="mt-1 text-xs text-muted">المسافة: {ride.distanceKm} كم · الدفع نقداً</p>
          {ACTIVE_STATUSES.includes(ride.status) ? (
            <button
              onClick={cancelRide}
              className="mt-3 w-full rounded-xl border border-red-200 py-2 text-sm font-bold text-red-600 transition hover:bg-red-50"
            >
              إلغاء الرحلة
            </button>
          ) : (
            <GoldButton onClick={resetRide} className="mt-3 w-full py-2 text-sm">
              رحلة جديدة
            </GoldButton>
          )}
        </div>
      )}

      {error && <p className="text-center text-sm font-semibold text-red-600">{error}</p>}
    </div>
  );
}
