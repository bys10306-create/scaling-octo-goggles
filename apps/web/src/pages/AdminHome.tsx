import { useEffect, useState } from 'react';
import { api } from '../api';
import { BrandHeader } from '../components/BrandHeader';
import { connectSocket, disconnectSocket } from '../socket';
import {
  DOC_LABELS,
  formatIqd,
  LINE_AUDIENCE_LABELS,
  RIDE_STATUS_LABELS,
  type DriverDocument,
  type ReportItem,
  type Ride,
  type SosEvent,
} from '../types';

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

function DocStatus({ status }: { status: DriverDocument['status'] }) {
  const style =
    status === 'approved'
      ? 'bg-emerald-50 text-emerald-700'
      : status === 'rejected'
        ? 'bg-red-50 text-red-600'
        : 'bg-champagne text-gold-deep';
  const label = status === 'approved' ? 'مقبول' : status === 'rejected' ? 'مرفوض' : 'قيد المراجعة';
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${style}`}>{label}</span>;
}

export default function AdminHome() {
  const [pending, setPending] = useState<PendingDriver[]>([]);
  const [rides, setRides] = useState<Ride[]>([]);
  const [lines, setLines] = useState<AdminLine[]>([]);
  const [sos, setSos] = useState<SosEvent[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [docsByUser, setDocsByUser] = useState<Record<string, DriverDocument[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    try {
      const [p, r, l, s, rep] = await Promise.all([
        api<PendingDriver[]>('/drivers/pending'),
        api<Ride[]>('/rides/mine'),
        api<AdminLine[]>('/lines/all'),
        api<SosEvent[]>('/safety/sos'),
        api<ReportItem[]>('/safety/reports'),
      ]);
      setPending(p);
      setRides(r);
      setLines(l);
      setSos(s);
      setReports(rep);
    } catch (err) {
      setError((err as Error).message);
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const socket = connectSocket();
    socket.on('sos:alert', (e: SosEvent) => setSos((prev) => [e, ...prev]));
    socket.on('report:new', () => {
      void load();
    });
    return () => {
      disconnectSocket();
    };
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

  async function handleSos(id: string) {
    setError('');
    try {
      await api(`/safety/sos/${id}/handle`, { method: 'POST' });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function resolveReport(id: string, suspend: boolean) {
    setError('');
    try {
      await api(`/safety/reports/${id}/resolve`, { method: 'POST', body: { suspend } });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function loadDocs(userId: string) {
    setError('');
    try {
      const data = await api<{ documents: DriverDocument[] }>(`/documents/driver/${userId}`);
      setDocsByUser((prev) => ({ ...prev, [userId]: data.documents }));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function reviewDoc(doc: DriverDocument, approve: boolean) {
    setError('');
    try {
      await api(`/documents/${doc.id}/review`, { method: 'POST', body: { approve } });
      await loadDocs(doc.userId);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const cardClass = 'rounded-3xl border border-gold/20 bg-white p-4 shadow-gold-card';

  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-4 p-4 pb-8">
      <BrandHeader roleLabel="لوحة الإدارة" />

      {sos.length > 0 && (
        <section className="rounded-3xl border-2 border-red-400 bg-red-50 p-4 shadow-sm">
          <h2 className="mb-2 font-display font-extrabold text-red-700">
            🆘 نداءات استغاثة مفتوحة ({sos.length})
          </h2>
          <ul className="space-y-2">
            {sos.map((s) => (
              <li key={s.id} className="rounded-xl border border-red-200 bg-white p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-red-700">
                      من: <span dir="ltr">{s.reporterPhone}</span>
                    </p>
                    <p className="text-xs text-muted">
                      {new Date(s.createdAt).toLocaleString('en-GB')} · حالة الرحلة:{' '}
                      {s.rideStatus ? RIDE_STATUS_LABELS[s.rideStatus as Ride['status']] : 'غير مرتبطة برحلة'}
                      {s.lat != null && s.lng != null && (
                        <>
                          {' '}
                          · الموقع:{' '}
                          <a
                            className="font-bold text-blue-600 underline"
                            href={`https://www.google.com/maps?q=${s.lat},${s.lng}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {s.lat.toFixed(4)}, {s.lng.toFixed(4)}
                          </a>
                        </>
                      )}
                    </p>
                  </div>
                  <button
                    onClick={() => handleSos(s.id)}
                    className="rounded-lg bg-red-600 px-4 py-1.5 text-sm font-bold text-white"
                  >
                    تمت المعالجة
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={cardClass}>
        <h2 className="mb-3 font-display font-extrabold text-charcoal">
          سائقات بانتظار التوثيق ({pending.length})
        </h2>
        {loading ? (
          <p className="text-sm text-muted">جاري التحميل...</p>
        ) : pending.length === 0 ? (
          <p className="text-sm text-muted">لا توجد طلبات توثيق جديدة.</p>
        ) : (
          <ul className="space-y-2">
            {pending.map((d) => (
              <li key={d.userId} className="rounded-xl border border-gold/20 bg-ivory p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="text-charcoal">
                    <p className="font-bold">
                      {d.name ?? 'بدون اسم'} · <span dir="ltr">{d.phone}</span>
                    </p>
                    <p className="text-xs text-muted">
                      🚗 {d.vehicleModel ?? '—'} · {d.vehicleColor ?? '—'} · لوحة:{' '}
                      <span dir="ltr">{d.plateNo ?? '—'}</span> · رخصة: <span dir="ltr">{d.licenseNo ?? '—'}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => loadDocs(d.userId)}
                      className="rounded-lg border border-gold/40 bg-white px-3 py-1.5 text-xs font-bold text-gold-deep"
                    >
                      المستندات
                    </button>
                    <button
                      onClick={() => verify(d.userId, true)}
                      className="rounded-lg bg-gradient-to-l from-gold to-gold-dark px-4 py-1.5 text-sm font-bold text-white shadow-gold-soft"
                    >
                      توثيق
                    </button>
                    <button
                      onClick={() => verify(d.userId, false)}
                      className="rounded-lg border border-red-200 px-4 py-1.5 text-sm font-bold text-red-600"
                    >
                      رفض
                    </button>
                  </div>
                </div>

                {docsByUser[d.userId] && (
                  <div className="mt-2 grid grid-cols-2 gap-2 border-t border-gold/15 pt-2 sm:grid-cols-3">
                    {docsByUser[d.userId].length === 0 && (
                      <p className="col-span-full text-xs text-muted">لم ترفع أي مستندات بعد.</p>
                    )}
                    {docsByUser[d.userId].map((doc) => (
                      <div key={doc.id} className="rounded-lg border border-gold/20 bg-white p-2">
                        <a href={`/uploads/${doc.filePath}`} target="_blank" rel="noreferrer">
                          <img
                            src={`/uploads/${doc.filePath}`}
                            alt={DOC_LABELS[doc.type]}
                            className="h-24 w-full rounded-md object-cover"
                          />
                        </a>
                        <div className="mt-1 flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-charcoal">{DOC_LABELS[doc.type]}</span>
                          <DocStatus status={doc.status} />
                        </div>
                        <div className="mt-1 flex gap-1">
                          <button
                            onClick={() => reviewDoc(doc, true)}
                            className="flex-1 rounded bg-emerald-600 py-0.5 text-[11px] font-bold text-white"
                          >
                            قبول
                          </button>
                          <button
                            onClick={() => reviewDoc(doc, false)}
                            className="flex-1 rounded border border-red-200 py-0.5 text-[11px] font-bold text-red-600"
                          >
                            رفض
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {reports.length > 0 && (
        <section className={cardClass}>
          <h2 className="mb-3 font-display font-extrabold text-charcoal">البلاغات ({reports.length})</h2>
          <ul className="space-y-2">
            {reports.map((r) => (
              <li key={r.id} className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-charcoal">
                    <p className="font-bold">
                      {r.reason}{' '}
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] ${
                          r.status === 'open' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {r.status === 'open' ? 'مفتوح' : 'محلول'}
                      </span>
                    </p>
                    <p className="text-xs text-muted">
                      المبلِّغة: <span dir="ltr">{r.reporterPhone}</span> ← بحق: <span dir="ltr">{r.targetPhone}</span>
                      {r.targetStatus === 'suspended' && ' (موقوفة)'}
                    </p>
                    {r.details && <p className="mt-1 text-xs text-muted">«{r.details}»</p>}
                  </div>
                  {r.status === 'open' && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => resolveReport(r.id, false)}
                        className="rounded-lg border border-[#e5dec9] bg-white px-3 py-1.5 text-xs font-bold text-muted"
                      >
                        حل البلاغ
                      </button>
                      <button
                        onClick={() => resolveReport(r.id, true)}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        تعليق الحساب
                      </button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={cardClass}>
        <h2 className="mb-3 font-display font-extrabold text-charcoal">خطوط النقل الشهري ({lines.length})</h2>
        {loading ? (
          <p className="text-sm text-muted">جاري التحميل...</p>
        ) : lines.length === 0 ? (
          <p className="text-sm text-muted">لا توجد خطوط بعد.</p>
        ) : (
          <ul className="space-y-2">
            {lines.map((l) => (
              <li key={l.id} className="rounded-xl border border-gold/20 bg-ivory p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="text-charcoal">
                    <p className="font-bold">
                      {l.title}{' '}
                      <span className="text-xs font-normal text-gold-dark">({LINE_AUDIENCE_LABELS[l.audience]})</span>
                    </p>
                    <p className="text-xs text-muted">
                      سائقة: <span dir="ltr">{l.driverPhone}</span> · 🕐 {l.departureTime} · {formatIqd(l.monthlyFeeIqd)} · {l.seatsTaken}/{l.capacity} مقعد
                    </p>
                  </div>
                  <button
                    onClick={() => toggleLine(l)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      l.status === 'active' ? 'border border-red-200 text-red-600' : 'bg-gradient-to-l from-gold to-gold-dark text-white'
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

      <section className={cardClass}>
        <h2 className="mb-3 font-display font-extrabold text-charcoal">آخر الرحلات</h2>
        {loading ? (
          <p className="text-sm text-muted">جاري التحميل...</p>
        ) : rides.length === 0 ? (
          <p className="text-sm text-muted">لا توجد رحلات بعد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-xs text-muted">
                  <th className="pb-2">الحالة</th>
                  <th className="pb-2">المسافة</th>
                  <th className="pb-2">الأجرة</th>
                  <th className="pb-2">التاريخ</th>
                </tr>
              </thead>
              <tbody>
                {rides.map((r) => (
                  <tr key={r.id} className="border-t border-gold/15">
                    <td className="py-2">{RIDE_STATUS_LABELS[r.status]}</td>
                    <td className="py-2">{r.distanceKm} كم</td>
                    <td className="py-2 font-semibold text-gold-dark">{formatIqd(r.fareIqd)}</td>
                    <td className="py-2 text-xs text-muted" dir="ltr">
                      {new Date(r.createdAt).toLocaleString('en-GB')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {error && <p className="text-center text-sm font-semibold text-red-600">{error}</p>}
    </div>
  );
}
