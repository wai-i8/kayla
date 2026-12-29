import { useEffect, useState } from 'react';

const STORAGE_KEY = 'kayla-keep-screen-awake';

function savedPreference() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

// Keep the preference on this browser, not in shared family data.
export function useScreenWakeLock(signedIn: boolean) {
  const [enabled, setEnabled] = useState(savedPreference);
  const [active, setActive] = useState(false);
  const supported = typeof navigator.wakeLock?.request === 'function';

  const changeEnabled = (next: boolean) => {
    setEnabled(next);
    try {
      localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // The preference still applies for this session.
    }
  };

  useEffect(() => {
    setActive(false);
    if (!enabled || !signedIn || !supported) return;

    let disposed = false;
    let pending = false;
    let lock: WakeLockSentinel | null = null;

    const release = () => {
      const current = lock;
      lock = null;
      if (!disposed) setActive(false);
      if (current && !current.released) void current.release().catch(() => {});
    };

    const request = async () => {
      if (disposed || pending || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      pending = true;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (disposed || document.visibilityState !== 'visible') {
          if (!next.released) await next.release();
          return;
        }
        lock = next;
        setActive(!next.released);
        next.addEventListener('release', () => {
          if (lock !== next) return;
          lock = null;
          if (!disposed) setActive(false);
        }, { once: true });
      } catch {
        if (!disposed) setActive(false);
      } finally {
        pending = false;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void request();
      else release();
    };
    const retry = () => { void request(); };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', retry);
    window.addEventListener('pageshow', retry);
    document.addEventListener('pointerdown', retry);
    void request();

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', retry);
      window.removeEventListener('pageshow', retry);
      document.removeEventListener('pointerdown', retry);
      release();
    };
  }, [enabled, signedIn, supported]);

  return { enabled, active: active && enabled && signedIn, supported, changeEnabled };
}
