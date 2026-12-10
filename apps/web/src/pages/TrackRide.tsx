import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { MapView } from '../components/MapView';
import { formatIqd, RIDE_STATUS_LABELS, type TrackInfo } from '../types';

export default function TrackRide() {
  const { token } = useParams();
  const [info, setInfo] = useState<TrackInfo | null>(null);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState('');

  useEffect(() => {
    let alive = true;

    async function poll() {
      try {
        const res = await fetch(`/api/public/track/${token}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'تعذر تحميل التتبع');
        if (alive) {
          setInfo(data as TrackInfo);
          setError('');
          setUpdatedAt(new Date().toLocaleTimeString('en-GB'));
        }
      } catch (err) {
        if (alive) setError((err as Error).message);
      }
    }

    void poll();
    const timer = setInterval(poll, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [token]);

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col gap-4 p-4 pb-8">
      <header className="flex items-center gap-2.5 border-b border-gold/25 pb-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-gold-light via-gold to-gold-dark text-lg text-white shadow-gold-soft">
          🚕
        </div>
        <div>
          <div className="font-display text-sm font-black leading-none text-charcoal">تكسي نسائي</div>
          <div className="mt-1 text-[10px] font-bold tracking-wider text-gold-dark">
            تتبع رحلة · البصرة
          </div>
        </div>
      </header>

      {info && (
        <div className="overflow-hidden rounded-[28px] bg-white shadow-gold-card">
          <MapView
            pickup={info.pickup}
            dropoff={info.dropoff}
            driver={info.driverPos}
            className="h-72 w-full"
          />
        </div>
      )}

      {info && (
        <div className="rounded-3xl border border-gold/20 bg-white p-4 shadow-gold-card">
          <div className="flex items-center justify-between">
            <h1 className="font-display font-extrabold text-charcoal">
              {RIDE_STATUS_LABELS[info.status]}
            </h1>
            <span className="font-display text-sm font-black text-gold-dark">
              {formatIqd(info.fareIqd)}
            </span>
          </div>
          {info.vehicle && (
            <p className="mt-1 text-xs font-semibold text-muted">
              🚗 {info.vehicle.model ?? 'سيارة'} · {info.vehicle.color ?? ''} · لوحة:{' '}
              <span dir="ltr">{info.vehicle.plate ?? '—'}</span>
            </p>
          )}
          <p className="mt-2 text-[11px] text-muted/80">
            تحديث تلقائي كل 5 ثوانٍ {updatedAt && `· آخر تحديث ${updatedAt}`}
          </p>
        </div>
      )}

      {!info && !error && <p className="text-center text-sm text-muted">جاري تحميل التتبع...</p>}
      {error && <p className="text-center text-sm font-semibold text-red-600">{error}</p>}
    </div>
  );
}
