import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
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
  const { user, driverProfile, signOut } = useAuth();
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

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate('/driver')} className="text-slate-500">
            ←
          </button>
          <div>
            <h1 className="text-lg font-bold text-slate-800">خطوطي الشهرية 🚌</h1>
            <p className="text-xs text-slate-500">{user?.phone} · حساب سائقة</p>
          </div>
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

      {!approved ? (
        <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
          يجب توثيق حسابك كسائقة أولاً قبل إنشاء خطوط النقل الشهري.
        </p>
      ) : (
        <>
          <form onSubmit={createLine} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
            <h2 className="font-bold text-slate-800">إنشاء خط جديد</h2>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="اسم الخط (مثال: خط الجامعة - المعقل)"
              className="w-full rounded-xl border border-slate-300 px-4 py-2.5 outline-none focus:border-rose-500"
            />
            <div className="grid grid-cols-2 gap-2">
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
                  className={`rounded-xl border p-2 text-sm font-semibold ${
                    audience === key
                      ? 'border-rose-600 bg-rose-50 text-rose-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={1}
                max={20}
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
                placeholder="عدد المقاعد"
                className="w-full rounded-xl border border-slate-300 px-4 py-2.5 outline-none focus:border-rose-500"
              />
              <input
                type="number"
                min={0}
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                placeholder="الأجرة الشهرية (د.ع)"
                className="w-full rounded-xl border border-slate-300 px-4 py-2.5 outline-none focus:border-rose-500"
              />
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-4 py-2.5 outline-none focus:border-rose-500"
              />
              <input
                value={days}
                onChange={(e) => setDays(e.target.value)}
                placeholder="أيام العمل"
                className="w-full rounded-xl border border-slate-300 px-4 py-2.5 outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <p className="mb-2 text-sm text-slate-600">
                المحطات ({stops.length}) — اضغطي على الخريطة لإضافة محطة بالترتيب
              </p>
              <MapView stops={stops} onMapClick={addStop} className="h-56 w-full rounded-xl" />
              <ul className="mt-2 space-y-1">
                {stops.map((s, i) => (
                  <li key={i} className="flex items-center gap-2 text-sm">
                    <span className="text-violet-700">{i + 1}.</span>
                    <input
                      value={s.label}
                      onChange={(e) =>
                        setStops((prev) =>
                          prev.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                        )
                      }
                      placeholder={`اسم المحطة ${i + 1}`}
                      className="flex-1 rounded-lg border border-slate-200 px-2 py-1 text-sm outline-none focus:border-rose-500"
                    />
                    <button
                      type="button"
                      onClick={() => setStops((prev) => prev.filter((_, j) => j !== i))}
                      className="text-xs text-red-600"
                    >
                      حذف
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <button
              disabled={busy || !title || !fee || stops.length < 2}
              className="w-full rounded-xl bg-rose-600 py-2.5 font-bold text-white disabled:opacity-50"
            >
              {busy ? '...' : 'إنشاء الخط'}
            </button>
          </form>

          <section className="space-y-3">
            <h2 className="font-bold text-slate-800">خطوطي</h2>
            {lines.length === 0 && (
              <p className="rounded-2xl bg-white p-4 text-sm text-slate-400 shadow-sm">
                لا توجد خطوط بعد.
              </p>
            )}
            {lines.map((line) => (
              <div key={line.id} className="rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-800">{line.title}</h3>
                  <span
                    className={`rounded-lg px-2 py-0.5 text-xs font-semibold ${
                      line.status === 'active'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {line.status === 'active' ? 'نشط' : 'موقوف'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {LINE_AUDIENCE_LABELS[line.audience]} · 🕐 {line.departureTime} · {line.days} ·{' '}
                  {formatIqd(line.monthlyFeeIqd)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {line.seatsTaken}/{line.capacity} مقعد مشغول · {formatMonth(line.month)}
                </p>

                {line.subscribers.length > 0 && (
                  <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2">
                    {line.subscribers.map((s) => (
                      <li key={s.id} className="flex items-center justify-between text-sm">
                        <span dir="ltr" className="text-slate-600">
                          {s.phone}
                        </span>
                        <span className="flex items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                              s.paymentStatus === 'paid'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {s.paymentStatus === 'paid' ? 'مدفوع' : 'غير مدفوع'}
                          </span>
                          <button
                            onClick={() => markPaid(s.id, s.paymentStatus !== 'paid')}
                            className="text-xs text-rose-600 hover:underline"
                          >
                            {s.paymentStatus === 'paid' ? 'إلغاء الدفع' : 'تأكيد الدفع'}
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <button
                  onClick={() => toggleStatus(line)}
                  className="mt-3 w-full rounded-xl border border-slate-200 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                >
                  {line.status === 'active' ? 'إيقاف الخط مؤقتاً' : 'تفعيل الخط'}
                </button>
              </div>
            ))}
          </section>
        </>
      )}

      {error && <p className="text-center text-sm text-red-600">{error}</p>}
    </div>
  );
}
