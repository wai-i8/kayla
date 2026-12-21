import { useEffect, useState } from 'react';
import type { BabyRecord } from '../types';
import { estimatedSleepEndAt } from '../lib/sleep';
import { recentFeedHours } from '../lib/feedVolume';

export function useRecordClock(records: BabyRecord[], includeFeedTotals = false) {
  const [, setCheckedAt] = useState(Date.now);

  useEffect(() => {
    const endTimes = records.map(estimatedSleepEndAt).filter((end): end is number => end !== undefined);
    if (includeFeedTotals) {
      const now = Date.now();
      for (const record of records) {
        if (record.type !== 'feed' || !record.details?.amountMl) continue;
        if (record.occurredAt > now) endTimes.push(record.occurredAt);
        for (const hours of recentFeedHours) {
          // The exact cutoff is still included in the total.
          const expiresAt = record.occurredAt + hours * 3_600_000 + 1;
          if (expiresAt > now) endTimes.push(expiresAt);
        }
      }
    }
    if (!endTimes.length) return;
    let timer: number | undefined;

    function schedule() {
      window.clearTimeout(timer);
      const now = Date.now();
      let nextEnd = Infinity;
      for (const end of endTimes) {
        if (end > now && end < nextEnd) nextEnd = end;
      }
      if (Number.isFinite(nextEnd)) timer = window.setTimeout(refresh, Math.min(nextEnd - now, 2_147_483_647));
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
  }, [records, includeFeedTotals]);

  return Date.now();
}
