import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';

export function BrandHeader({ roleLabel, right }: { roleLabel: string; right?: ReactNode }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();

  return (
    <header className="flex items-center justify-between border-b border-gold/25 bg-white px-4 py-2.5">
      <div className="flex items-center gap-2.5">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-gold-light via-gold to-gold-dark text-lg text-white shadow-gold-soft">
          🚕
        </div>
        <div>
          <div className="font-display text-sm font-black leading-none text-charcoal">تكسي نسائي</div>
          <div className="mt-1 text-[10px] font-bold tracking-wider text-gold-dark">
            {roleLabel} • البصرة
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {right}
        <button
          onClick={() => {
            signOut();
            navigate('/login');
          }}
          className="rounded-lg px-2 py-1 text-xs font-bold text-muted transition hover:text-charcoal"
        >
          خروج
        </button>
      </div>
    </header>
  );
}

export function GoldButton({
  children,
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`rounded-xl bg-gradient-to-l from-gold to-gold-dark px-4 py-2.5 font-bold text-white shadow-gold-soft transition hover:opacity-95 active:scale-[0.99] disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}
