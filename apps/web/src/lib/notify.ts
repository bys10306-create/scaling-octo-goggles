/** نغمة تنبيه بسيطة بدون ملفات صوتية */
export function playAlertSound() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1180].forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.18;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, start);
      osc.start(start);
      osc.stop(start + 0.13);
    });
    window.setTimeout(() => void ctx.close(), 800);
  } catch {
    // المتصفح قد يمنع الصوت قبل أول تفاعل من المستخدم - نتجاهل
  }
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

export function showNotification(title: string, body: string) {
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, icon: '/icons/icon-192.png' });
    }
  } catch {
    // بعض المتصفحات تتطلب Service Worker للإشعارات - نتجاهل
  }
}

/** صوت + إشعار المتصفح إن كان مسموحاً */
export function alertUser(title: string, body: string) {
  playAlertSound();
  showNotification(title, body);
}
