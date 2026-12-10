import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import {
  formatIqd,
  formatMonth,
  LINE_AUDIENCE_LABELS,
  type LineWithSeats,
  type MySubscription,
} from '../types';

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export default function CustomerLines() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [lines, setLines] = useState<LineWithSeats[]>([]);
  const [subs, setSubs] = useState<MySubscription[]>([]);
  const [filter, setFilter] = useState<'all' | 'students' | 'employees'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const q = filter === 'all' ? '' : `?audience=${filter}`;
      const [l, s] = await Promise.all([
        api<LineWithSeats[]>(`/lines${q}`),
        api<MySubscription[]>('/lines/my-subscriptions'),
      ]);
      setLines(l);
      setSubs(s);
    } catch (err) {
      setError((err as Error).message);
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, [filter]);

  const month = currentMonth();
  const subscribedLineIds = new Set(
    subs.filter((s) => s.status === 'active' && s.month === month).map((s) => s.lineId),
  );

  async function subscribe(lineId: string) {
    setBusyId(lineId);
    setError('');
    try {
      await api(`/lines/${lineId}/subscribe`, { method: 'POST' });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusyId(null);
  }

  async function cancel(subId: string) {
    setError('');
    try {
      await api(`/lines/subscriptions/${subId}/cancel`, { method: 'POST' });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate('/customer')} className="text-slate-500">
            ←
          </button>
          <div>
            <h1 className="text-lg font-bold text-slate-800">النقل الشهري 🚌</h1>
            <p className="text-xs text-slate-500">{user?.phone} · حساب عميلة</p>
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

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ['all', 'الكل'],
            ['students', 'طالبات'],
            ['employees', 'موظفات'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`rounded-xl border p-2 text-sm font-semibold transition ${
              filter === key
                ? 'border-rose-600 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <section className="space-y-3">
        <h2 className="font-bold text-slate-800">الخطوط المتاحة</h2>
        {loading && <p className="text-sm text-slate-400">جاري التحميل...</p>}
        {!loading && lines.length === 0 && (
          <p className="rounded-2xl bg-white p-4 text-sm text-slate-400 shadow-sm">
            لا توجد خطوط متاحة حالياً.
          </p>
        )}
        {lines.map((line) => {
          const subscribed = subscribedLineIds.has(line.id);
          return (
            <div key={line.id} className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-800">{line.title}</h3>
                <span className="rounded-lg bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">
                  {LINE_AUDIENCE_LABELS[line.audience]}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                🕐 {line.departureTime} · {line.days}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                المحطات: {line.stops.map((s, i) => `${i + 1}. ${s.label || 'محطة'}`).join(' ← ')}
              </p>
              <div className="mt-3 flex items-center justify-between">
                <div>
                  <p className="font-bold text-rose-600">{formatIqd(line.monthlyFeeIqd)} / شهرياً</p>
                  <p className="text-xs text-slate-400">
                    {line.seatsLeft} مقعد متبقٍ من {line.capacity}
                  </p>
                </div>
                <button
                  onClick={() => subscribe(line.id)}
                  disabled={busyId === line.id || subscribed || line.seatsLeft === 0}
                  className={`rounded-xl px-4 py-2 text-sm font-bold text-white transition disabled:opacity-50 ${
                    subscribed ? 'bg-emerald-600' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {subscribed ? 'مشتركة ✓' : line.seatsLeft === 0 ? 'مكتمل' : 'اشتراك'}
                </button>
              </div>
            </div>
          );
        })}
      </section>

      <section className="space-y-2">
        <h2 className="font-bold text-slate-800">اشتراكاتي</h2>
        {subs.length === 0 ? (
          <p className="rounded-2xl bg-white p-4 text-sm text-slate-400 shadow-sm">
            لا توجد اشتراكات بعد.
          </p>
        ) : (
          subs.map((s) => (
            <div key={s.id} className="rounded-2xl bg-white p-3 shadow-sm">
              <div className="flex items-center justify-between text-sm">
                <div>
                  <p className="font-semibold text-slate-800">{s.lineTitle}</p>
                  <p className="text-xs text-slate-500">
                    {formatMonth(s.month)} · {s.lineTime} · {formatIqd(s.lineFee)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-lg px-2 py-0.5 text-xs font-semibold ${
                      s.paymentStatus === 'paid'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {s.paymentStatus === 'paid' ? 'مدفوع' : 'غير مدفوع'}
                  </span>
                  {s.status === 'active' && s.month === month && (
                    <button
                      onClick={() => cancel(s.id)}
                      className="text-xs text-red-600 hover:underline"
                    >
                      إلغاء
                    </button>
                  )}
                  {s.status === 'cancelled' && (
                    <span className="text-xs text-slate-400">ملغى</span>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
        <p className="text-center text-xs text-slate-400">الدفع نقداً للسائقة عند بداية الشهر</p>
      </section>

      {error && <p className="text-center text-sm text-red-600">{error}</p>}
    </div>
  );
}
