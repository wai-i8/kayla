import { useLanguage } from '../i18n/LanguageProvider';
import { localizeContent, type Translate } from '../i18n/locale';
import remindersEnglish from '../i18n/reminders.en.json';
import { useEffect, useMemo, useState } from 'react';
import type { BabyProfile } from '../types';
import { getDailyBabyReminders } from '../lib/reminderEngine';
import type { BabyReminder } from '../data/babyReminders';
import { Icon } from './Icon';
import { useDialogFocus } from '../hooks/useDialogFocus';


const SEEN_STORAGE_PREFIX = 'kayla.daily-reminders.seen.v2';

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function readPreviouslySeenReminderIds(profile: BabyProfile) {
  if (typeof window === 'undefined') return new Set<string>();
  try {
    const raw = window.localStorage.getItem(`${SEEN_STORAGE_PREFIX}:${profile.dateOfBirth}`);
    if (!raw) return new Set<string>();
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    const today = localDateKey();
    return new Set(
      Object.entries(parsed)
        .filter(([date]) => date !== today)
        .flatMap(([, ids]) => Array.isArray(ids) ? ids : []),
    );
  } catch {
    return new Set<string>();
  }
}

function rememberTodayReminders(profile: BabyProfile, ids: string[]) {
  if (typeof window === 'undefined' || !ids.length) return;
  try {
    const storageKey = `${SEEN_STORAGE_PREFIX}:${profile.dateOfBirth}`;
    const raw = window.localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) as Record<string, string[]> : {};
    parsed[localDateKey()] = ids;

    // Keep roughly the first year only; prevents an ever-growing localStorage key.
    const trimmed = Object.fromEntries(Object.entries(parsed).sort(([a], [b]) => b.localeCompare(a)).slice(0, 400));
    window.localStorage.setItem(storageKey, JSON.stringify(trimmed));
  } catch {
    // Browsers can disable storage; reminders still work with deterministic rotation.
  }
}

interface DailyBabyRemindersProps {
  profile: BabyProfile | null;
  onOpenGuide: (sectionId?: string) => void;
}

function ageLabel(days: number, weeks: number, months: number, t: Translate) {
  if (days === 0) return t('出生第 1 日');
  if (days < 14) return t('出生第 {0} 日', days + 1);
  if (days < 56) return t('{0} 週 {1} 日', weeks, days % 7);
  return t('{0} 個月{1}', months, days % 30 ? t(' {0} 日', days % 30) : '');
}

function badgeLabel(reminder: BabyReminder) {
  if (reminder.priority === 'important') return '重要';
  if (reminder.kind === 'screening') return '檢查';
  if (reminder.kind === 'preparation') return '預備';
  if (reminder.priority === 'action') return '今日留意';
  return null;
}

function ReminderRow({ reminder: source, onOpenDetail, onOpenGuide }: { reminder: BabyReminder; onOpenDetail: (reminder: BabyReminder) => void; onOpenGuide: (sectionId?: string) => void }) {
  const { language, t } = useLanguage();
  const reminder = language === 'en-GB' ? localizeContent(source, remindersEnglish) : source;
  const badge = badgeLabel(reminder);
  return (
    <article className={`daily-reminder-row priority-${reminder.priority}`} data-testid={`daily-reminder-${reminder.id}`}>
      <div className="daily-reminder-emoji" aria-hidden="true">{reminder.emoji}</div>
      <div className="daily-reminder-copy">
        <div className="daily-reminder-title-line">
          <h3>{reminder.title}</h3>
          {badge && <span className={`reminder-priority priority-${reminder.priority}`}>{t(badge)}</span>}
        </div>
        <p>{reminder.shortText}</p>
        <div className="daily-reminder-actions">
          <button type="button" className="text-button" onClick={() => onOpenDetail(source)}>{t('點解而家要知？')}</button>
          {reminder.guideTargetId && <button type="button" className="text-button reminder-guide-link" onClick={() => onOpenGuide(reminder.guideTargetId)}>{t('開啟指南')} <Icon name="chevron" size={13} /></button>}
        </div>
      </div>
    </article>
  );
}

function DetailBlock({ label, children, tone }: { label: string; children: string; tone?: 'normal' | 'action' | 'help' }) {
  return (
    <section className={`reminder-detail-block${tone ? ` tone-${tone}` : ''}`}>
      <h3>{label}</h3>
      <p>{children}</p>
    </section>
  );
}

function ReminderDialog({ reminder: source, onClose, onOpenGuide }: { reminder: BabyReminder; onClose: () => void; onOpenGuide: (sectionId?: string) => void }) {
  const { language, t } = useLanguage();
  const reminder = language === 'en-GB' ? localizeContent(source, remindersEnglish) : source;
  const dialogRef = useDialogFocus(true, onClose);
  return (
    <div className="modal-backdrop reminder-dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section ref={dialogRef} className="reminder-dialog" role="dialog" aria-modal="true" aria-labelledby="reminder-detail-title">
        <header className="reminder-dialog-header">
          <div><span className="daily-reminder-dialog-emoji" aria-hidden="true">{reminder.emoji}</span><div><p className="eyebrow">{t('是日注意事項')}</p><h2 id="reminder-detail-title">{reminder.title}</h2></div></div>
          <button type="button" className="icon-button" onClick={onClose} aria-label={t('關閉提醒詳情')}><Icon name="close" size={20} /></button>
        </header>
        <div className="reminder-dialog-content">
          <div className="reminder-detail-flow" aria-label={t('育兒知識解釋')}>
            <DetailBlock label={t('會見到咩')}>{reminder.shortText}</DetailBlock>
            <DetailBlock label={t('點解呢個階段會出現')}>{reminder.whyNow}</DetailBlock>
            <DetailBlock label={t('正常情況係點')} tone="normal">{reminder.normalText}</DetailBlock>
            {reminder.notYetText && <DetailBlock label={t('如果仲未做到／未出現')} tone="normal">{reminder.notYetText}</DetailBlock>}
            <DetailBlock label={t('而家可以點做')} tone="action">{reminder.actionText}</DetailBlock>
            {reminder.whenToAsk && <DetailBlock label={t('咩情況要搵人問')} tone="help">{reminder.whenToAsk}</DetailBlock>}
          </div>
          <div className="reminder-disclaimer"><Icon name="shield" size={16} /><span>{t('一般育兒／產後恢復資訊，不取代 midwife、health visitor、GP 或醫生按你同 BB 情況提供嘅個別建議。')}</span></div>
          <div className="reminder-dialog-actions">
            {reminder.guideTargetId && <button type="button" className="primary-button" onClick={() => { onClose(); onOpenGuide(reminder.guideTargetId); }}>{t('開啟相關指南')} <Icon name="chevron" size={16} /></button>}
            {reminder.sourceUrl && <a className="secondary-button" href={reminder.sourceUrl} target="_blank" rel="noreferrer">{t('參考：{0}', reminder.sourceName || t('官方資料'))}</a>}
          </div>
        </div>
      </section>
    </div>
  );
}

export function DailyBabyReminders({ profile, onOpenGuide }: DailyBabyRemindersProps) {
  const { t } = useLanguage();
  const [detail, setDetail] = useState<BabyReminder | null>(null);
  const previouslySeen = useMemo(() => profile ? readPreviouslySeenReminderIds(profile) : new Set<string>(), [profile?.dateOfBirth]);
  const result = profile ? getDailyBabyReminders(profile, Date.now(), 3, previouslySeen) : null;

  useEffect(() => {
    if (!profile || !result?.reminders.length) return;
    rememberTodayReminders(profile, result.reminders.map((item) => item.id));
  }, [profile?.dateOfBirth, result?.age.babyAgeDays, result?.reminders.map((item) => item.id).join('|')]);

  if (!profile) return null;

  if (!result?.age.valid || result.age.future) {
    return (
      <section className="daily-reminders-card daily-reminders-empty" aria-labelledby="daily-reminders-title" data-testid="daily-baby-reminders">
        <div className="daily-reminders-heading"><div><p className="eyebrow">TODAY · AGE-AWARE</p><h2 id="daily-reminders-title">{t('是日注意事項')}</h2></div></div>
        <p>{result?.age.future ? t('出生日期似乎係未來日期，請到設定檢查 BB 資料。') : t('設定有效出生日期後，呢度會按 BB 日齡顯示是日注意事項。')}</p>
      </section>
    );
  }

  return (
    <>
      <section className="daily-reminders-card" aria-labelledby="daily-reminders-title" data-testid="daily-baby-reminders">
        <div className="daily-reminders-heading">
          <div>
            <p className="eyebrow">TODAY · AGE-AWARE</p>
            <h2 id="daily-reminders-title">{t('是日注意事項')}</h2>
            <p>{t('BB 而家係 {0}。只顯示今日真正值得知嘅 BB 成長／照顧同媽媽產後恢復重點。', ageLabel(result.age.babyAgeDays, result.age.babyAgeWeeks, result.age.babyAgeMonths, t))}</p>
          </div>
        </div>
        {result.reminders.length ? (
          <div className="daily-reminder-list">
            {result.reminders.map((reminder) => <ReminderRow key={reminder.id} reminder={reminder} onOpenDetail={setDetail} onOpenGuide={onOpenGuide} />)}
          </div>
        ) : (
          <p className="daily-reminders-no-results">{t('今日暫時未配對到合適嘅階段知識；請檢查 BB 出生日期設定。')}</p>
        )}
      </section>
      {detail && <ReminderDialog reminder={detail} onClose={() => setDetail(null)} onOpenGuide={onOpenGuide} />}
    </>
  );
}
