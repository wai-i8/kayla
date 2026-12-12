import { useEffect, useState } from 'react';
import type { BabyRecord } from '../types';
import { estimatedSleepEndAt } from '../lib/sleep';

export function useSleepClock(records: BabyRecord[]) {
  const [, setCheckedAt] = useState(Date.now);

  useEffect(() => {
    const endTimes = records.map(estimatedSleepEndAt).filter((end): end is number => end !== undefined);
    if (!endTimes.length) return;
    let timer: number | undefined;

    function schedule() {
      window.clearTimeout(timer);
      const now = Date.now();
      let nextEnd = Infinity;
      for (const end of endTimes) {
        if (end > now && end < nextEnd) nextEnd = end;
      }
      if (Number.isFinite(nextEnd)) timer = window.setTimeout(refresh, nextEnd - now);
    }

    function refresh() {
      setCheckedAt(Date.now());
      schedule();
    }

    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [records]);

  return Date.now();
}
