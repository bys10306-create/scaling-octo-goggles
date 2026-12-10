import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { BrandHeader, GoldButton } from '../components/BrandHeader';
import { MapView } from '../components/MapView';
import {
  formatIqd,
  formatMonth,
  LINE_AUDIENCE_LABELS,
  type LineAudience,
  type LineWithSeats,
} from '../types';

type Subscriber = {
  id: string;
  customerId: string;
  name: string | null;
  phone: string;
  month: string;
  status: 'active' | 'cancelled';
  paymentStatus: 'unpaid' | 'paid';
  createdAt: string;
};

type DriverLine = LineWithSeats & { subscribers: Subscriber[] };

type StopDraft = { lat: number; lng: number; label: string };

export default function DriverLines() {
  const { user, driverProfile } = useAuth();
  const navigate = useNavigate();
  const approved = driverProfile?.verificationStatus === 'approved';

  const [lines, setLines] = useState<DriverLine[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState('');
  const [audience, setAudience] = useState<LineAudience>('students');
  const [capacity, setCapacity] = useState(4);
  const [fee, setFee] = useState('');
  const [time, setTime] = useState('07:30');
  const [days, setDays] = useState('الأحد - الخميس');
  const [stops, setStops] = useState<StopDraft[]>([]);

  async function load() {
    try {
      setLines(await api<DriverLine[]>('/lines/mine'));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    if (approved) void load();
  }, [approved]);

  function addStop(lat: number, lng: number) {
    setStops((prev) => [...prev, { lat, lng, label: '' }]);
  }

  async function createLine(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/lines', {
        method: 'POST',
        body: {
          title,
          audience,
          capacity,
          monthlyFeeIqd: Number(fee),
          departureTime: time,
          days,
          stops,
        },
      });
      setTitle('');
      setFee('');
      setStops([]);
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function markPaid(subId: string, paid: boolean) {
    setError('');
    try {
      await api(`/lines/subscriptions/${subId}/payment`, { method: 'POST', body: { paid } });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function toggleStatus(line: DriverLine) {
    setError('');
    try {
      await api(`/lines/${line.id}/status`, {
        method: 'POST',
        body: { status: line.status === 'active' ? 'suspended' : 'active' },
      });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const inputClass =
    'w-full rounded-xl border border-[#e5dec9] bg-ivory px-4 py-2.5 text-charcoal outline-none transition focus:border-gold';

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col gap-4 p-4 pb-8 md:max-w-3xl">
      <BrandHeader
        roleLabel="حساب سائقة"
        right={
          <button onClick={() => navigate('/driver')} className="text-xs font-bold text-gold-dark">
            رجوع
          </button>
        }
      />

      <div className="text-center">
        <h1 className="font-display text-xl font-black text-charcoal">خطوطي الشهرية 🚌</h1>
        <p className="text-xs font-bold text-muted">{user?.phone}</p>
      </div>

      {!approved ? (
        <p className="rounded-2xl border border-gold/30 bg-champagne p-4 text-sm font-semibold text-gold-deep">
          يجب توثيق حسابك كسائقة أولاً قبل إنشاء خطوط النقل الشهري.
        </p>
      ) : (
        <>
          <form onSubmit={createLine} className="space-y-3 rounded-3xl border border-gold/20 bg-white p-4 shadow-gold-card">
            <h2 className="font-display font-extrabold text-charcoal">إنشاء خط جديد</h2>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="اسم الخط (مثال: خط الجامعة - المعقل)"
              className={inputClass}
            />
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['students', 'طالبات'],
                  ['employees', 'موظفات'],
                  ['both', 'الكل'],
                ] as const
              ).map(([key, label]) => (
                <button
                  type="button"
                  key={key}
                  onClick={() => setAudience(key)}
                  className={`rounded-xl border p-2 text-sm font-bold transition ${
                    audience === key
                      ? 'border-gold bg-champagne text-gold-deep'
                      : 'border-[#e5dec9] text-muted hover:border-gold/40'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min={1} max={20} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} placeholder="عدد المقاعد" className={inputClass} />
              <input type="number" min={0} value={fee} onChange={(e) => setFee(e.target.value)} placeholder="الأجرة الشهرية (د.ع)" className={inputClass} />
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} />
              <input value={days} onChange={(e) => setDays(e.target.value)} placeholder="أيام العمل" className={inputClass} />
            </div>

            <div>
              <p className="mb-2 text-sm font-semibold text-charcoal">
                المحطات ({stops.length}) — اضغطي على الخريطة لإضافة محطة بالترتيب
              </p>
              <div className="overflow-hidden rounded-xl border border-gold/20">
                <MapView stops={stops} onMapClick={addStop} className="h-56 w-full" />
              </div>
              <ul className="mt-2 space-y-1">
                {stops.map((s, i) => (
                  <li key={i} className="flex items-center gap-2 text-sm">
                    <span className="font-bold text-gold-dark">{i + 1}.</span>
                    <input
                      value={s.label}
                      onChange={(e) =>
                        setStops((prev) => prev.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
                      }
                      placeholder={`اسم المحطة ${i + 1}`}
                      className="flex-1 rounded-lg border border-[#e5dec9] bg-ivory px-2 py-1 text-sm outline-none focus:border-gold"
                    />
                    <button type="button" onClick={() => setStops((prev) => prev.filter((_, j) => j !== i))} className="text-xs font-bold text-red-600">
                      حذف
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <GoldButton type="submit" disabled={busy || !title || !fee || stops.length < 2} className="w-full">
              {busy ? '...' : 'إنشاء الخط'}
            </GoldButton>
          </form>

          <section className="space-y-3">
            <h2 className="font-display font-extrabold text-charcoal">خطوطي</h2>
            {lines.length === 0 && (
              <p className="rounded-2xl border border-gold/20 bg-white p-4 text-sm text-muted shadow-gold-card">
                لا توجد خطوط بعد.
              </p>
            )}
            {lines.map((line) => (
              <div key={line.id} className="rounded-3xl border border-gold/20 bg-white p-4 shadow-gold-card">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-extrabold text-charcoal">{line.title}</h3>
                  <span
                    className={`rounded-lg px-2 py-0.5 text-xs font-bold ${
                      line.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-ivory-warm text-muted'
                    }`}
                  >
                    {line.status === 'active' ? 'نشط' : 'موقوف'}
                  </span>
                </div>
                <p className="mt-1 text-xs font-semibold text-muted">
                  {LINE_AUDIENCE_LABELS[line.audience]} · 🕐 {line.departureTime} · {line.days} · {formatIqd(line.monthlyFeeIqd)}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {line.seatsTaken}/{line.capacity} مقعد مشغول · {formatMonth(line.month)}
                </p>

                {line.subscribers.length > 0 && (
                  <ul className="mt-2 space-y-1 border-t border-gold/15 pt-2">
                    {line.subscribers.map((s) => (
                      <li key={s.id} className="flex items-center justify-between text-sm">
                        <span dir="ltr" className="text-charcoal">
                          {s.phone}
                        </span>
                        <span className="flex items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                              s.paymentStatus === 'paid' ? 'bg-emerald-50 text-emerald-700' : 'bg-champagne text-gold-deep'
                            }`}
                          >
                            {s.paymentStatus === 'paid' ? 'مدفوع' : 'غير مدفوع'}
                          </span>
                          <button onClick={() => markPaid(s.id, s.paymentStatus !== 'paid')} className="text-xs font-bold text-gold-dark hover:underline">
                            {s.paymentStatus === 'paid' ? 'إلغاء الدفع' : 'تأكيد الدفع'}
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <button
                  onClick={() => toggleStatus(line)}
                  className="mt-3 w-full rounded-xl border border-[#e5dec9] py-1.5 text-xs font-bold text-muted transition hover:bg-ivory"
                >
                  {line.status === 'active' ? 'إيقاف الخط مؤقتاً' : 'تفعيل الخط'}
                </button>
              </div>
            ))}
          </section>
        </>
      )}

      {error && <p className="text-center text-sm font-semibold text-red-600">{error}</p>}
    </div>
  );
}
