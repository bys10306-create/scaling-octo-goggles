import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import type { Role, User } from '../types';

export default function Login() {
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Role>('customer');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [pendingUser, setPendingUser] = useState<{ token: string; user: User } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { signIn } = useAuth();
  const navigate = useNavigate();

  async function requestOtp(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api<{ ok: boolean; devCode?: string }>('/auth/request-otp', {
        method: 'POST',
        body: { phone },
      });
      setDevCode(res.devCode ?? null);
      setStep('code');
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  function finish(res: { token: string; user: User }) {
    signIn(res.token, res.user);
    const path =
      res.user.role === 'driver' ? '/driver' : res.user.role === 'admin' ? '/admin' : '/customer';
    navigate(path, { replace: true });
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api<{ token: string; user: User }>('/auth/verify-otp', {
        method: 'POST',
        body: { phone, code, role },
      });
      if (res.user.role !== 'admin' && res.user.role !== role) {
        // الرقم مسجل مسبقاً بنوع آخر - نطلبه تأكيداً بدل الدخول الصامت
        setPendingUser(res);
      } else {
        finish(res);
      }
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-lg">
        <div className="mb-6 text-center">
          <div className="text-4xl">🚕</div>
          <h1 className="mt-2 text-2xl font-bold text-slate-800">تكسي نسائي</h1>
          <p className="text-sm text-slate-500">البصرة · سائقات وعميلات نساء فقط</p>
        </div>

        {step === 'phone' ? (
          <form onSubmit={requestOtp} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(['customer', 'driver'] as const).map((r) => (
                <button
                  type="button"
                  key={r}
                  onClick={() => setRole(r)}
                  className={`rounded-xl border p-3 text-sm font-semibold transition ${
                    role === r
                      ? 'border-rose-600 bg-rose-50 text-rose-700'
                      : 'border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {r === 'customer' ? '👩 حساب عميلة' : '🚗 حساب سائقة'}
                </button>
              ))}
            </div>
            <p className="text-center text-[11px] text-slate-400">
              اختيار النوع يطبَّق عند أول تسجيل برقم جديد فقط
            </p>
            <input
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="07XX XXX XXXX"
              inputMode="tel"
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center outline-none focus:border-rose-500"
            />
            <button
              disabled={busy || phone.trim().length < 10}
              className="w-full rounded-xl bg-rose-600 py-3 font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
            >
              {busy ? '...' : 'إرسال رمز التحقق'}
            </button>
            <p className="text-center text-xs text-slate-400">
              التسجيل للنساء فقط · الدخول برقم هاتفك العراقي
            </p>
          </form>
        ) : pendingUser ? (
          <div className="space-y-3">
            <p className="rounded-xl bg-amber-50 p-3 text-center text-sm text-amber-800">
              هذا الرقم مسجّل مسبقًا كـ«{pendingUser.user.role === 'driver' ? 'سائقة' : 'عميلة'}»
              ولا يتغيّر نوع الحساب بعد التسجيل.
            </p>
            <button
              onClick={() => finish(pendingUser)}
              className="w-full rounded-xl bg-rose-600 py-3 font-bold text-white transition hover:bg-rose-700"
            >
              المتابعة كـ{pendingUser.user.role === 'driver' ? 'سائقة' : 'عميلة'}
            </button>
            <button
              type="button"
              onClick={() => setPendingUser(null)}
              className="w-full text-sm text-slate-500"
            >
              رجوع
            </button>
          </div>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            {devCode && (
              <div className="rounded-xl bg-amber-50 p-3 text-center text-sm text-amber-800">
                رمز التطوير: <b dir="ltr">{devCode}</b>
              </div>
            )}
            <input
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="رمز التحقق"
              inputMode="numeric"
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center tracking-widest outline-none focus:border-rose-500"
            />
            <button
              disabled={busy || code.trim().length < 4}
              className="w-full rounded-xl bg-rose-600 py-3 font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
            >
              {busy ? '...' : 'دخول'}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep('phone');
                setCode('');
                setDevCode(null);
                setPendingUser(null);
              }}
              className="w-full text-sm text-slate-500"
            >
              تغيير الرقم
            </button>
          </form>
        )}

        {error && <p className="mt-3 text-center text-sm text-red-600">{error}</p>}
      </div>
    </div>
  );
}
