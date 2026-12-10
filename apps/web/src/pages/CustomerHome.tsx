import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { BrandHeader, GoldButton } from '../components/BrandHeader';
import { InstallApp } from '../components/InstallApp';
import { MapView } from '../components/MapView';
import { alertUser, ensureNotificationPermission } from '../lib/notify';
import { connectSocket, disconnectSocket } from '../socket';
import {
  ACTIVE_STATUSES,
  estimateFare,
  formatIqd,
  haversineKm,
  REPORT_REASONS,
  RIDE_STATUS_LABELS,
  type GeoSearchResult,
  type Ride,
  type RouteInfo,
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
  const [sosConfirm, setSosConfirm] = useState(false);
  const [sosSent, setSosSent] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [shareMsg, setShareMsg] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [reportDone, setReportDone] = useState(false);
  const [history, setHistory] = useState<Ride[]>([]);
  const [stars, setStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingDone, setRatingDone] = useState(false);
  const [notifyOn, setNotifyOn] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted',
  );
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<GeoSearchResult[]>([]);
  const [searchErr, setSearchErr] = useState('');
  const [route, setRoute] = useState<RouteInfo | null>(null);

  useEffect(() => {
    api<Ride[]>('/rides/mine')
      .then((rows) => {
        setHistory(rows);
        const active = rows.find((r) => ACTIVE_STATUSES.includes(r.status));
        if (active) {
          setRide(active);
          setPickup({ lat: active.pickupLat, lng: active.pickupLng });
          setDropoff({ lat: active.dropoffLat, lng: active.dropoffLng });
        }
      })
      .catch(() => {});

    const socket = connectSocket();
    socket.on('ride:updated', (r: Ride) => {
      setRide((prev) => (!prev || prev.id === r.id || ACTIVE_STATUSES.includes(r.status) ? r : prev));
      setHistory((prev) =>
        prev.some((x) => x.id === r.id) ? prev.map((x) => (x.id === r.id ? r : x)) : [r, ...prev],
      );
      if (r.status === 'accepted') alertUser('تحديث رحلتك', 'السائقة قبلت طلبك وهي في الطريق');
      if (r.status === 'arrived') alertUser('تحديث رحلتك', 'السائقة وصلت مكان الانطلاق');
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
    const km = route?.distanceKm ?? haversineKm(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng);
    return {
      km: Math.round(km * 100) / 100,
      fare: estimateFare(km),
      durationMin: route?.durationMin ?? null,
    };
  }, [pickup, dropoff, route]);

  // المسار الفعلي على الطرق بين الانطلاق والوجهة
  useEffect(() => {
    if (!pickup || !dropoff) {
      setRoute(null);
      return;
    }
    let alive = true;
    api<RouteInfo>(
      `/geo/route?fromLat=${pickup.lat}&fromLng=${pickup.lng}&toLat=${dropoff.lat}&toLng=${dropoff.lng}`,
    )
      .then((r) => {
        if (alive) setRoute(r);
      })
      .catch(() => {
        if (alive) setRoute(null);
      });
    return () => {
      alive = false;
    };
  }, [pickup, dropoff]);

  async function searchAddress(e: FormEvent) {
    e.preventDefault();
    setSearchErr('');
    try {
      setSearchResults(await api<GeoSearchResult[]>(`/geo/search?q=${encodeURIComponent(searchQ.trim())}`));
    } catch (err) {
      setSearchErr((err as Error).message);
      setSearchResults([]);
    }
  }

  function pickSearchResult(r: GeoSearchResult) {
    if (picker === 'pickup') {
      setPickup({ lat: r.lat, lng: r.lng });
      setPicker('dropoff');
    } else {
      setDropoff({ lat: r.lat, lng: r.lng });
      setPicker('pickup');
    }
    setSearchResults([]);
    setSearchQ('');
  }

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
    setSosConfirm(false);
    setSosSent(false);
    setShareUrl('');
    setShareMsg('');
    setReportOpen(false);
    setReportDone(false);
    setStars(5);
    setRatingComment('');
    setRatingDone(false);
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
    if (!ride) return;
    setError('');
    try {
      const pos = await currentPosition();
      await api('/safety/sos', { method: 'POST', body: { rideId: ride.id, ...pos } });
      setSosConfirm(false);
      setSosSent(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function shareRide() {
    if (!ride) return;
    setError('');
    try {
      const { token } = await api<{ token: string }>(`/rides/${ride.id}/share`, { method: 'POST' });
      const url = `${window.location.origin}/track/${token}`;
      setShareUrl(url);
      try {
        await navigator.clipboard.writeText(url);
        setShareMsg('تم نسخ الرابط ✓');
      } catch {
        setShareMsg('انسخي الرابط يدويًا');
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function sendReport() {
    if (!ride?.driverId) return;
    setError('');
    try {
      await api('/safety/reports', {
        method: 'POST',
        body: {
          targetUserId: ride.driverId,
          rideId: ride.id,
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
    if (!ride) return;
    setError('');
    try {
      await api('/ratings', {
        method: 'POST',
        body: { rideId: ride.id, stars, comment: ratingComment },
      });
      setRatingDone(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const pastRides = history.filter((r) => !ACTIVE_STATUSES.includes(r.status));

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col gap-4 p-4 pb-8 md:max-w-xl">
      <BrandHeader
        roleLabel="حساب عميلة"
        right={
          <>
            {!notifyOn && typeof Notification !== 'undefined' && (
              <button
                onClick={async () => setNotifyOn(await ensureNotificationPermission())}
                title="تفعيل الإشعارات"
                className="rounded-lg border border-gold/40 bg-champagne px-2 py-1 text-[11px] font-bold text-gold-deep"
              >
                🔔
              </button>
            )}
            <InstallApp className="rounded-lg border border-gold/40 bg-champagne px-2 py-1 text-[11px] font-bold text-gold-deep" />
          </>
        }
      />

      <div className="rounded-2xl border border-gold/20 bg-white p-3 shadow-gold-card">
        <form onSubmit={searchAddress} className="flex gap-2">
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder={picker === 'pickup' ? '🔍 ابحثي عن مكان الانطلاق...' : '🔍 ابحثي عن الوجهة...'}
            className="flex-1 rounded-xl border border-[#e5dec9] bg-ivory px-3 py-2 text-sm text-charcoal outline-none focus:border-gold"
          />
          <button
            disabled={searchQ.trim().length < 3}
            className="rounded-xl bg-gradient-to-l from-gold to-gold-dark px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            بحث
          </button>
        </form>
        {searchErr && <p className="mt-2 text-center text-xs font-semibold text-red-600">{searchErr}</p>}
        {searchResults.length > 0 && (
          <ul className="mt-2 max-h-44 divide-y divide-gold/10 overflow-y-auto rounded-xl border border-gold/20">
            {searchResults.map((r, i) => (
              <li key={i}>
                <button
                  onClick={() => pickSearchResult(r)}
                  className="w-full px-3 py-2 text-right text-xs text-charcoal transition hover:bg-ivory"
                >
                  {r.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="overflow-hidden rounded-[28px] bg-white shadow-gold-card">
        <MapView
          pickup={pickup}
          dropoff={dropoff}
          driver={driverPos}
          route={route?.geometry ?? null}
          onMapClick={handleMapClick}
          className="h-64 w-full sm:h-72"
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
                <span>
                  {estimate.km} كم{estimate.durationMin ? ` · ~${estimate.durationMin} دقيقة` : ''}
                </span>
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
            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={shareRide}
                  className="rounded-xl border border-gold/40 bg-champagne py-2 text-sm font-bold text-gold-deep"
                >
                  📤 مشاركة الرحلة
                </button>
                <button
                  onClick={() => setSosConfirm(true)}
                  className="rounded-xl bg-red-600 py-2 text-sm font-bold text-white shadow-sm"
                >
                  🆘 استغاثة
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

              {shareUrl && (
                <div className="rounded-xl border border-gold/30 bg-ivory p-2">
                  <p className="mb-1 text-center text-xs font-bold text-gold-deep">{shareMsg}</p>
                  <input
                    dir="ltr"
                    readOnly
                    value={shareUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full rounded-lg border border-gold/30 bg-white px-2 py-1 text-center text-[11px] text-charcoal outline-none"
                  />
                  <p className="mt-1 text-center text-[10px] text-muted">
                    شاركي الرابط مع من تثقين لمتابعة رحلتك لحظيًا
                  </p>
                </div>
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
              ) : ride.driverId ? (
                <button
                  onClick={() => setReportOpen(true)}
                  className="w-full text-center text-xs font-bold text-rose-600 hover:underline"
                >
                  🚩 الإبلاغ عن السائقة
                </button>
              ) : null}

              <button
                onClick={cancelRide}
                className="w-full rounded-xl border border-red-200 py-2 text-sm font-bold text-red-600 transition hover:bg-red-50"
              >
                إلغاء الرحلة
              </button>
            </div>
          ) : (
            <GoldButton onClick={resetRide} className="mt-3 w-full py-2 text-sm">
              رحلة جديدة
            </GoldButton>
          )}

          {ride.status === 'completed' && !ratingDone && (
            <div className="mt-3 rounded-2xl border border-gold/30 bg-ivory p-3">
              <p className="text-center text-sm font-bold text-charcoal">قيّمي السائقة</p>
              <div className="mt-1 flex justify-center gap-1 text-3xl" dir="ltr">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    onClick={() => setStars(n)}
                    className={n <= stars ? 'text-gold' : 'text-[#d8d2c4]'}
                  >
                    ★
                  </button>
                ))}
              </div>
              <textarea
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                rows={2}
                placeholder="ملاحظة (اختياري)"
                className="mt-2 w-full rounded-lg border border-[#e5dec9] bg-white px-2 py-1.5 text-sm outline-none focus:border-gold"
              />
              <GoldButton onClick={submitRating} className="mt-2 w-full py-2 text-sm">
                إرسال التقييم
              </GoldButton>
            </div>
          )}
          {ride.status === 'completed' && ratingDone && (
            <p className="mt-3 text-center text-sm font-bold text-gold-dark">شكراً لتقييمك 💛</p>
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
                  {r.distanceKm} كم · {formatIqd(r.fareIqd)} ·{' '}
                  {new Date(r.createdAt).toLocaleDateString('ar-IQ')}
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
