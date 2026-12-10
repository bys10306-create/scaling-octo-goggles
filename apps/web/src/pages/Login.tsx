import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { InstallApp } from '../components/InstallApp';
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
      <div className="w-full max-w-md rounded-[32px] border border-gold/30 bg-white p-6 shadow-gold-card">
        <div className="mb-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-gold-light via-gold to-gold-dark text-3xl shadow-gold-soft">
            🚕
          </div>
          <h1 className="mt-3 font-display text-2xl font-black text-charcoal">تكسي نسائي</h1>
          <p className="mt-1 text-xs font-bold text-muted">البصرة · سائقات وعميلات نساء فقط</p>
        </div>

        {step === 'phone' ? (
          <form onSubmit={requestOtp} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(['customer', 'driver'] as const).map((r) => (
                <button
                  type="button"
                  key={r}
                  onClick={() => setRole(r)}
                  className={`rounded-xl border p-3 text-sm font-bold transition ${
                    role === r
                      ? 'border-gold bg-champagne text-gold-deep shadow-gold-card'
                      : 'border-[#e5dec9] bg-white text-muted hover:border-gold/40'
                  }`}
                >
                  {r === 'customer' ? '👩 حساب عميلة' : '🚗 حساب سائقة'}
                </button>
              ))}
            </div>
            <p className="text-center text-[11px] text-muted/80">
              اختيار النوع يطبَّق عند أول تسجيل برقم جديد فقط
            </p>
            <input
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="07XX XXX XXXX"
              inputMode="tel"
              className="w-full rounded-xl border border-[#e5dec9] bg-ivory px-4 py-3 text-center text-charcoal outline-none transition focus:border-gold"
            />
            <button
              disabled={busy || phone.trim().length < 10}
              className="w-full rounded-xl bg-gradient-to-l from-gold to-gold-dark py-3 font-bold text-white shadow-gold-soft transition hover:opacity-95 disabled:opacity-50"
            >
              {busy ? '...' : 'إرسال رمز التحقق'}
            </button>
            <p className="text-center text-xs text-muted/80">التسجيل للنساء فقط · الدخول برقم هاتفك العراقي</p>
          </form>
        ) : pendingUser ? (
          <div className="space-y-3">
            <p className="rounded-xl border border-gold/30 bg-champagne p-3 text-center text-sm font-semibold text-gold-deep">
              هذا الرقم مسجّل مسبقًا كـ«{pendingUser.user.role === 'driver' ? 'سائقة' : 'عميلة'}» ولا
              يتغيّر نوع الحساب بعد التسجيل.
            </p>
            <button
              onClick={() => finish(pendingUser)}
              className="w-full rounded-xl bg-gradient-to-l from-gold to-gold-dark py-3 font-bold text-white shadow-gold-soft transition hover:opacity-95"
            >
              المتابعة كـ{pendingUser.user.role === 'driver' ? 'سائقة' : 'عميلة'}
            </button>
            <button
              type="button"
              onClick={() => setPendingUser(null)}
              className="w-full text-sm text-muted"
            >
              رجوع
            </button>
          </div>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            {devCode && (
              <div className="rounded-xl border border-gold/30 bg-champagne p-3 text-center text-sm font-semibold text-gold-deep">
                رمز التطوير: <b dir="ltr">{devCode}</b>
              </div>
            )}
            <input
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="رمز التحقق"
              inputMode="numeric"
              className="w-full rounded-xl border border-[#e5dec9] bg-ivory px-4 py-3 text-center tracking-widest text-charcoal outline-none transition focus:border-gold"
            />
            <button
              disabled={busy || code.trim().length < 4}
              className="w-full rounded-xl bg-gradient-to-l from-gold to-gold-dark py-3 font-bold text-white shadow-gold-soft transition hover:opacity-95 disabled:opacity-50"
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
              className="w-full text-sm text-muted"
            >
              تغيير الرقم
            </button>
          </form>
        )}

        {error && <p className="mt-3 text-center text-sm font-semibold text-red-600">{error}</p>}

        <div className="mt-5 flex justify-center">
          <InstallApp className="flex items-center gap-1.5 rounded-full border border-gold/40 bg-champagne px-4 py-1.5 text-xs font-bold text-gold-deep" />
        </div>
      </div>
    </div>
  );
}
