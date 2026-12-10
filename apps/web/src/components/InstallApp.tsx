import { useEffect, useState } from 'react';

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

/** زر يظهر فقط عندما يدعم المتصفح تثبيت التطبيق (PWA) */
export function InstallApp({ className }: { className?: string }) {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!promptEvent) return null;

  return (
    <button
      onClick={async () => {
        await promptEvent.prompt();
        setPromptEvent(null);
      }}
      className={
        className ??
        'rounded-xl border border-gold/40 bg-white px-4 py-2 text-sm font-bold text-gold-deep shadow-gold-card'
      }
    >
      📲 تثبيت التطبيق على جهازك
    </button>
  );
}
