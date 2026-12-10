import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { formatIqd, LINE_AUDIENCE_LABELS, RIDE_STATUS_LABELS, type Ride } from '../types';

type PendingDriver = {
  userId: string;
  name: string | null;
  phone: string;
  licenseNo: string | null;
  vehicleModel: string | null;
  vehicleColor: string | null;
  plateNo: string | null;
};

type AdminLine = {
  id: string;
  title: string;
  audience: 'students' | 'employees' | 'both';
  capacity: number;
  monthlyFeeIqd: number;
  departureTime: string;
  status: 'active' | 'suspended';
  driverPhone: string;
  seatsTaken: number;
};

export default function AdminHome() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [pending, setPending] = useState<PendingDriver[]>([]);
  const [rides, setRides] = useState<Ride[]>([]);
  const [lines, setLines] = useState<AdminLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    try {
      const [p, r, l] = await Promise.all([
        api<PendingDriver[]>('/drivers/pending'),
        api<Ride[]>('/rides/mine'),
        api<AdminLine[]>('/lines/all'),
      ]);
      setPending(p);
      setRides(r);
      setLines(l);
    } catch (err) {
      setError((err as Error).message);
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  async function verify(userId: string, approve: boolean) {
    setError('');
    try {
      await api(`/drivers/${userId}/verify`, { method: 'POST', body: { approve } });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function toggleLine(line: AdminLine) {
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
    <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-slate-800">لوحة الإدارة 🛡️</h1>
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

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-3 font-bold text-slate-800">سائقات بانتظار التوثيق ({pending.length})</h2>
        {loading ? (
          <p className="text-sm text-slate-400">جاري التحميل...</p>
        ) : pending.length === 0 ? (
          <p className="text-sm text-slate-400">لا توجد طلبات توثيق جديدة.</p>
        ) : (
          <ul className="space-y-2">
            {pending.map((d) => (
              <li key={d.userId} className="rounded-xl border border-slate-100 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="text-slate-700">
                    <p className="font-semibold">{d.name ?? 'بدون اسم'} · <span dir="ltr">{d.phone}</span></p>
                    <p className="text-xs text-slate-500">
                      🚗 {d.vehicleModel ?? '—'} · {d.vehicleColor ?? '—'} · لوحة: <span dir="ltr">{d.plateNo ?? '—'}</span> · رخصة: <span dir="ltr">{d.licenseNo ?? '—'}</span>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => verify(d.userId, true)}
                      className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-bold text-white"
                    >
                      توثيق
                    </button>
                    <button
                      onClick={() => verify(d.userId, false)}
                      className="rounded-lg border border-red-200 px-4 py-1.5 text-sm text-red-600"
                    >
                      رفض
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-3 font-bold text-slate-800">خطوط النقل الشهري ({lines.length})</h2>
        {loading ? (
          <p className="text-sm text-slate-400">جاري التحميل...</p>
        ) : lines.length === 0 ? (
          <p className="text-sm text-slate-400">لا توجد خطوط بعد.</p>
        ) : (
          <ul className="space-y-2">
            {lines.map((l) => (
              <li key={l.id} className="rounded-xl border border-slate-100 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="text-slate-700">
                    <p className="font-semibold">
                      {l.title}{' '}
                      <span className="text-xs font-normal text-violet-700">
                        ({LINE_AUDIENCE_LABELS[l.audience]})
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      سائقة: <span dir="ltr">{l.driverPhone}</span> · 🕐 {l.departureTime} ·{' '}
                      {formatIqd(l.monthlyFeeIqd)} · {l.seatsTaken}/{l.capacity} مقعد
                    </p>
                  </div>
                  <button
                    onClick={() => toggleLine(l)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      l.status === 'active'
                        ? 'border border-red-200 text-red-600'
                        : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {l.status === 'active' ? 'إيقاف' : 'تفعيل'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-3 font-bold text-slate-800">آخر الرحلات</h2>
        {loading ? (
          <p className="text-sm text-slate-400">جاري التحميل...</p>
        ) : rides.length === 0 ? (
          <p className="text-sm text-slate-400">لا توجد رحلات بعد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-xs text-slate-400">
                  <th className="pb-2">الحالة</th>
                  <th className="pb-2">المسافة</th>
                  <th className="pb-2">الأجرة</th>
                  <th className="pb-2">التاريخ</th>
                </tr>
              </thead>
              <tbody>
                {rides.map((r) => (
                  <tr key={r.id} className="border-t border-slate-100">
                    <td className="py-2">{RIDE_STATUS_LABELS[r.status]}</td>
                    <td className="py-2">{r.distanceKm} كم</td>
                    <td className="py-2">{formatIqd(r.fareIqd)}</td>
                    <td className="py-2 text-xs text-slate-500" dir="ltr">
                      {new Date(r.createdAt).toLocaleString('en-GB')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {error && <p className="text-center text-sm text-red-600">{error}</p>}
    </div>
  );
}
