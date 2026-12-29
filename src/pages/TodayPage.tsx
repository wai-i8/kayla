import { useLanguage } from '../i18n/LanguageProvider';
import { useRef, useState } from 'react';
import { localizeContent, type Language, type Translate } from '../i18n/locale';
import timelineEnglish from '../i18n/timeline.en.json';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { ageInDays, dateInputValue, describeAge, formatLongDate, formatTime, startOfUkDay, ukHour } from '../lib/date';
import { ageTimelineSections } from '../data/guides/timeline';
import { getDailyGuideTip } from '../data/guides/dailyTips';
import type { BabyProfile, BabyRecord, RecordFilter } from '../types';
import { Icon } from '../components/Icon';
import { StepInput } from '../components/StepInput';
import { readDraft } from '../lib/recordDraft';
import { formatMedicineAdministration } from '../lib/medicine';
import { formatWeightKg, getNappyTimes, isRecordDraft, recordDisplayTime } from '../lib/records';
import { useRecordClock } from '../hooks/useRecordClock';
import { getFeedTimes, getRecentFeedTotals } from '../lib/feedVolume';
import { DailyBabyReminders } from '../components/DailyBabyReminders';

interface TodayPageProps {
  profile: BabyProfile | null;
  records: BabyRecord[];
  onAdd: () => void;
  onAddNappy: () => void;
  onStartFeed: (amount: string) => Promise<void>;
  pendingFeed?: BabyRecord;
  onFinishFeed: (recordId: string) => Promise<void>;
  onOpenRecords: (filter: RecordFilter) => void;
  onOpenGuide: (sectionId?: string) => void;
  onOpenPhotos: () => void;
  onQuickCamera: () => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onSaveProfile: (profile: BabyProfile) => Promise<void>;
}

function currentGuideFor(days: number) {
  const safeDays = Math.max(0, days);
  return ageTimelineSections.find((entry) => safeDays >= entry.fromDays && safeDays <= entry.toDays);
}

function summariseDay(records: BabyRecord[], now: number) {
  const ordered = records.filter(record => !readDraft(record)).sort((a, b) => recordDisplayTime(b) - recordDisplayTime(a));
  const feeds = ordered.filter((record) => record.type === 'feed');
  const nappies = ordered.filter((record) => record.type === 'nappy');
  return {
    records: ordered,
    feeds,
    nappies,
    wetNappies: nappies.filter((record) => record.details?.nappyType === 'wet' || record.details?.nappyType === 'both'),
    dirtyNappies: nappies.filter((record) => record.details?.nappyType === 'dirty' || record.details?.nappyType === 'both'),
    pendingNappies: nappies.filter((record) => !record.details?.nappyType),
    lastFeed: feeds[0],
    lastTemperature: ordered.find((record) => record.type === 'temperature' && !isRecordDraft(record) && typeof record.details?.valueCelsius === 'number'),
    lastSleep: ordered.find((record) => record.type === 'sleep' && !isRecordDraft(record, now) && typeof record.details?.sleepMinutes === 'number'),
    lastMedicine: ordered.find((record) => record.type === 'medicine' && !isRecordDraft(record) && Boolean(record.details?.medicineName)),
    lastWeight: ordered.find((record) => record.type === 'weight' && !isRecordDraft(record) && typeof record.details?.weightKg === 'number'),
  };
}

function nappyBreakdown(summary: ReturnType<typeof summariseDay>, t: Translate) {
  return [
    t('{0} 濕', summary.wetNappies.length),
    t('{0} 便', summary.dirtyNappies.length),
    summary.pendingNappies.length ? t('{0} 待補', summary.pendingNappies.length) : '',
  ].filter(Boolean);
}

function formatRecentTime(record: BabyRecord | undefined, now: number, language: Language, t: Translate) {
  if (!record) return t('未有紀錄');
  const time = recordDisplayTime(record);
  const recordDate = dateInputValue(time);
  const todayDate = dateInputValue(startOfUkDay(0, now));
  const yesterdayDate = dateInputValue(startOfUkDay(-1, now));
  if (recordDate === todayDate) return t('今日 {0}', formatTime(time));
  if (recordDate === yesterdayDate) return t('昨日 {0}', formatTime(time));
  return `${new Intl.DateTimeFormat(language, { timeZone: 'Europe/London', month: 'numeric', day: 'numeric' }).format(time)} ${formatTime(time)}`;
}

function formatSleep(minutes: number | undefined, t: Translate) {
  if (minutes === undefined) return '—';
  if (minutes < 60) return t('{0}分', minutes);
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? t('{0}時{1}分', hours, remainder) : t('{0}小時', hours);
}

export function TodayPage({ profile, records, onAdd, onAddNappy, onStartFeed, pendingFeed, onFinishFeed, onOpenRecords, onOpenGuide, onOpenPhotos, onQuickCamera, onOpenProfile, onOpenSettings }: TodayPageProps) {
  const { language, t } = useLanguage();
  const [feedStatus, setFeedStatus] = useState<'idle' | 'saving' | 'started' | 'finished' | 'error'>('idle');
  const [editedFeedAmount, setEditedFeedAmount] = useState<string | null>(null);
  const feedBusy = useRef(false);
  const now = useRecordClock(records, true);
  const yesterdayStart = startOfUkDay(-1, now);
  const yesterdayDate = dateInputValue(yesterdayStart);
  const todayStart = startOfUkDay(0, now);
  const tomorrowStart = startOfUkDay(1, now);
  const recordsBetween = (start: number, end: number) => records.filter((record) => {
    const time = recordDisplayTime(record);
    return time >= start && time < end;
  });
  const today = summariseDay(recordsBetween(todayStart, tomorrowStart), now);
  const yesterday = summariseDay(recordsBetween(yesterdayStart, todayStart), now);
  const latest = summariseDay(records, now);
  const feedTotals = getRecentFeedTotals(latest.feeds, now);
  const feedTotalsLabel = feedTotals.map(({ hours, amountMl }) => t('過去 {0} 小時共 {1} mL', hours, amountMl)).join(' · ');
  const feedTimes = getFeedTimes(latest.feeds, now);
  const lastFeedLabel = feedTimes ? t('最近 {0}', formatTime(feedTimes.lastFeedAt)) : t('未有紀錄');
  const nextFeedLabel = feedTimes ? t('下次 {0}', formatTime(feedTimes.nextFeedAt)) : '';
  const lastAmount = latest.feeds.find((feed) => feed.details.amountMl !== undefined)?.details.amountMl;
  const feedAmount = editedFeedAmount ?? String(lastAmount ?? '');
  const latestWeight = latest.lastWeight?.details.weightKg;
  const weightLabel = latestWeight === undefined ? '' : formatWeightKg(latestWeight);
  const latestMedicineAdministration = latest.lastMedicine
    ? formatMedicineAdministration(latest.lastMedicine.details, language)
    : '';
  const medicineName = latest.lastMedicine?.details.medicineName || t('未有紀錄');
  const medicineLabel = latest.lastMedicine?.id === 'demo-medicine-1' ? t(medicineName) : medicineName;
  const nappyTimes = getNappyTimes(latest.nappies, now);
  const lastNappyLabel = nappyTimes ? t('最近 {0}', formatTime(nappyTimes.lastNappyAt)) : t('未有紀錄');
  const nextNappyLabel = nappyTimes ? t('下次 {0}', formatTime(nappyTimes.nextNappyAt)) : '';
  const todayNappyBreakdown = nappyBreakdown(today, t);
  const yesterdayNappyBreakdown = nappyBreakdown(yesterday, t).join(' | ');
  const ageDays = ageInDays(profile?.dateOfBirth);
  const sourceGuide = currentGuideFor(ageDays);
  const sourceTip = getDailyGuideTip(ageDays, now);
  const guide = language === 'en-GB' ? localizeContent(sourceGuide, timelineEnglish) : sourceGuide;
  const dailyTip = language === 'en-GB' ? localizeContent(sourceTip, timelineEnglish) : sourceTip;
  const hour = ukHour(now);
  const greeting = t(hour < 12 ? '早晨' : hour < 18 ? '午安' : '晚上好');
  const recentTime = (record?: BabyRecord) => formatRecentTime(record, now, language, t);
  const yesterdayLabel = formatLongDate(yesterdayStart, language);

  const toggleFeed = async () => {
    if (feedBusy.current) return;
    feedBusy.current = true;
    setFeedStatus('saving');
    try {
      if (pendingFeed) {
        await onFinishFeed(pendingFeed.id);
        setFeedStatus('finished');
      } else {
        await onStartFeed(feedAmount);
        setEditedFeedAmount(null);
        setFeedStatus('started');
      }
    } catch {
      setFeedStatus('error');
    } finally {
      feedBusy.current = false;
    }
  };

  const feedCard = (
    <div className="stat-card feed-stat-card">
      <button type="button" className="stat-top stat-history-link" data-testid="open-records-feed" aria-label={t('查看餵奶紀錄；今日已有 {0} 次；{1}', today.feeds.length, [lastFeedLabel, nextFeedLabel, feedTotalsLabel].filter(Boolean).join(' '))} onClick={() => onOpenRecords({ type: 'feed', date: null })}>
        <span className="record-icon tone-peach"><Icon name="bottle" size={19} /></span>
        <span>{t('餵奶')}</span>
        <span className="feed-totals" title={feedTotalsLabel}>
          {feedTotals.map(({ hours, amountMl }) => (
            <span key={hours}>
              {hours}h
              <strong>{amountMl} <small>mL</small></strong>
            </span>
          ))}
        </span>
      </button>
      <div className="stat-count-row">
        <strong>{today.feeds.length}<small> {t('次', today.feeds.length)}</small></strong>
        <span className="stat-detail feed-times">
          <span>{lastFeedLabel}</span>
          {nextFeedLabel && <span>{nextFeedLabel}</span>}
        </span>
        <form noValidate className="stat-actions" onSubmit={(event) => { event.preventDefault(); void toggleFeed(); }}>
          {pendingFeed ? (
            pendingFeed.details.amountMl !== undefined && <span>{pendingFeed.details.amountMl} mL</span>
          ) : (
            <StepInput type="number" label={t('奶量（mL，可留空）')} compactUnit="mL" placeholder="—"
              min={1} max={1000} allowTenths value={feedAmount} onChange={setEditedFeedAmount} disabled={feedStatus === 'saving'} />
          )}
          <button type="submit" className="primary-button stat-log-button feed-start-button" disabled={feedStatus === 'saving'}>
            {feedStatus === 'saving' ? t('儲存中…') : pendingFeed ? t('結束餵奶') : t('開始餵奶')}
          </button>
        </form>
      </div>
      <span className="sr-only" role="status">
        {feedStatus === 'started' && t('已記低餵奶開始時間')}
        {feedStatus === 'finished' && t('已記低餵奶結束時間')}
      </span>
      {feedStatus === 'error' && <span className="feed-action-error" role="alert">{t('未能儲存紀錄，請檢查網絡後再試。')}</span>}
    </div>
  );

  return (
    <div className="page today-page">
      <header className="mobile-page-header">
        <div>
          <p className="eyebrow">{formatLongDate(now, language)}</p>
          <h1>{t('{0}，{1}', greeting, profile?.name || t('屋企人'))}</h1>
        </div>
        <div className="mobile-header-actions">
          <button className="album-button" onClick={onOpenPhotos} aria-label={t('開啟私人相簿')} data-testid="mobile-open-photos"><img src={`${import.meta.env.BASE_URL}kayla-album.webp`} alt="" /></button>
          <button className="header-camera-button" type="button" onClick={onQuickCamera} aria-label={t('快捷影相')} data-testid="mobile-quick-camera"><Icon name="camera" /></button>
          <button className="avatar-button" onClick={onOpenSettings} aria-label={t('開啟設定')}><Icon name="user" /></button>
          <LanguageSwitch />
        </div>
      </header>

      {!profile ? (
        <>
          {feedCard}
          <section className="empty-profile-card">
            <div className="empty-illustration"><Icon name="user" size={34} /></div>
            <p className="eyebrow">{t('第一步')}</p>
            <h2>{t('先建立 BB 基本資料')}</h2>
            <p>{t('設定出生日期後，首頁就會自動顯示日齡、本週指南同疫苗日期。')}</p>
            <button className="primary-button" onClick={onOpenSettings}>{t('開始設定')}</button>
          </section>
        </>
      ) : (
        <>
          <section className="baby-hero">
            <button type="button" className="baby-avatar" onClick={onOpenProfile} aria-label={t('查看 BB 資料')}>
              <span>{(profile.name || 'B').slice(0, 1).toUpperCase()}</span>
            </button>
            <div className="baby-hero-copy">
              <p className="eyebrow">TODAY WITH {(profile.name || 'BB').toUpperCase()}</p>
              <h2>{describeAge(profile.dateOfBirth, language)}</h2>
              <p>{today.records.length ? t('今日已經有 {0} 項紀錄', today.records.length) : t('今日未有紀錄，慢慢嚟。')}</p>
            </div>
            <button type="button" className="baby-hero-records" onClick={() => onOpenRecords({ type: 'all', date: null })} aria-label={t('日常紀錄')} />
            <button type="button" className="hero-add" onClick={onAdd}><Icon name="plus" size={19} />{t('記一筆')}</button>
          </section>

          <section className="stat-grid" aria-label={t('今日摘要；選擇類型查看紀錄')}>
            {feedCard}
            <div className="stat-card nappy-stat-card">
              <button type="button" className="stat-top stat-history-link" data-testid="open-records-nappy" aria-label={t('查看尿片紀錄；今日已有 {0} 塊；{1}', today.nappies.length, [...todayNappyBreakdown, lastNappyLabel, nextNappyLabel].filter(Boolean).join(' | '))} onClick={() => onOpenRecords({ type: 'nappy', date: null })}>
                <span className="record-icon tone-sage"><Icon name="nappy" size={19} /></span>
                <span>{t('尿片')}</span>
              </button>
              <div className="stat-count-row">
                <div className="nappy-count-summary">
                  <strong>{today.nappies.length}<small> {t('塊', today.nappies.length)}</small></strong>
                  <span className="stat-detail nappy-breakdown">{todayNappyBreakdown.map(part => <span key={part}>{part}</span>)}</span>
                </div>
                <span className="stat-detail nappy-times">
                  <span>{lastNappyLabel}</span>
                  {nextNappyLabel && <span>{nextNappyLabel}</span>}
                </span>
                <button type="button" className="primary-button stat-actions stat-log-button" onClick={onAddNappy} aria-label={t('記一筆尿片')}>{t('記一筆')}</button>
              </div>
            </div>
            <div className="recent-stat-grid" role="group" data-testid="recent-records" aria-label={t('最近體溫、睡眠、藥物及體重紀錄')}>
              <button type="button" className="recent-stat-card" data-testid="open-records-temperature" aria-label={t('查看體溫紀錄；最近 {0}{1}；{2}', latest.lastTemperature?.details.valueCelsius?.toFixed(1) || t('未有紀錄'), latest.lastTemperature ? t(' 度') : '', recentTime(latest.lastTemperature))} onClick={() => onOpenRecords({ type: 'temperature', date: null })}>
                <span className="record-icon tone-rose" aria-hidden="true"><Icon name="temperature" size={18} /></span>
                <strong>{latest.lastTemperature?.details.valueCelsius?.toFixed(1) || '—'}<small>{latest.lastTemperature ? '°C' : ''}</small></strong>
                <span>{recentTime(latest.lastTemperature)}</span>
              </button>
              <button type="button" className="recent-stat-card" data-testid="open-records-sleep" aria-label={t('查看睡眠紀錄；最近 {0}；{1}', latest.lastSleep ? formatSleep(latest.lastSleep.details.sleepMinutes, t) : t('未有紀錄'), recentTime(latest.lastSleep))} onClick={() => onOpenRecords({ type: 'sleep', date: null })}>
                <span className="record-icon tone-blue" aria-hidden="true"><Icon name="moon" size={18} /></span>
                <strong>{formatSleep(latest.lastSleep?.details.sleepMinutes, t)}</strong>
                <span>{recentTime(latest.lastSleep)}</span>
              </button>
              <button type="button" className="recent-stat-card" data-testid="open-records-medicine" aria-label={t('查看藥物紀錄；最近 {0}{1}；{2}', medicineLabel, latestMedicineAdministration ? ` ${latestMedicineAdministration}` : '', recentTime(latest.lastMedicine))} onClick={() => onOpenRecords({ type: 'medicine', date: null })}>
                <span className="record-icon tone-gold" aria-hidden="true"><Icon name="medicine" size={18} /></span>
                <strong title={latest.lastMedicine ? medicineLabel : undefined}>{latest.lastMedicine ? medicineLabel : '—'}</strong>
                <span>{latestMedicineAdministration ? `${latestMedicineAdministration} | ` : ''}{recentTime(latest.lastMedicine)}</span>
              </button>
              <button type="button" className="recent-stat-card" data-testid="open-records-weight" aria-label={t('查看體重紀錄；最近 {0}{1}；{2}', weightLabel || t('未有紀錄'), weightLabel ? t(' 公斤') : '', recentTime(latest.lastWeight))} onClick={() => onOpenRecords({ type: 'weight', date: null })}>
                <span className="record-icon tone-sage" aria-hidden="true"><Icon name="weight" size={18} /></span>
                <strong>{weightLabel || '—'}<small>{weightLabel ? 'kg' : ''}</small></strong>
                <span>{recentTime(latest.lastWeight)}</span>
              </button>
            </div>
          </section>

          <section className="home-guide-stack" aria-label={t('BB 每日小知識及本週重點')} data-testid="home-guide-stack">
            <DailyBabyReminders profile={profile} onOpenGuide={onOpenGuide} />

            <button
              type="button"
              className="guide-feature daily-tip-card"
              onClick={() => onOpenGuide(dailyTip.guideTargetId)}
              data-testid="daily-tip-card"
              aria-label={t('每日小知識：{0}。{1}。開啟相關指南', dailyTip.title, dailyTip.text)}
            >
              <span className="guide-feature-badge"><Icon name={dailyTip.icon} size={18} /> {t('每日小知識')}</span>
              <span className="eyebrow">TODAY'S LITTLE TIP</span>
              <span className="guide-card-title">{dailyTip.title}</span>
              <span className="guide-card-summary">{dailyTip.text}</span>
              <span className="guide-card-cta" aria-hidden="true">{t('了解多啲')} <Icon name="chevron" size={17} /></span>
            </button>


            {guide ? (
              <button
                type="button"
                className="guide-feature weekly-focus-card"
                onClick={() => onOpenGuide(guide.id)}
                data-testid="weekly-focus-card"
                aria-label={t('本週重點：{0}，{1}。{2}。開啟完整指南', guide.ageLabel, guide.title, guide.highlights.join(language === 'en-GB' ? ' ' : '；'))}
              >
                <span className="guide-feature-badge"><Icon name="book" size={18} /> {t('本週重點')}</span>
                <span className="eyebrow">{guide.ageLabel}</span>
                <span className="guide-card-title">{guide.title}</span>
                <span className="guide-card-summary">{guide.summary}</span>
                <span className="guide-card-highlights" aria-hidden="true">
                  {guide.highlights.map((highlight) => <span key={highlight}>{highlight}</span>)}
                </span>
                <span className="guide-card-cta" aria-hidden="true">{t('開啟完整指南')} <Icon name="chevron" size={17} /></span>
              </button>
            ) : (
              <button
                type="button"
                className="guide-feature weekly-focus-card"
                onClick={() => onOpenGuide()}
                data-testid="weekly-focus-card"
                aria-label={t('Kayla 已超過出生至 6 個月時間線；開啟指南首頁')}
              >
                <span className="guide-feature-badge"><Icon name="book" size={18} /> {t('指南')}</span>
                <span className="eyebrow">{t('6 個月以上')}</span>
                <span className="guide-card-title">{t('出生至 6 個月時間線已完成')}</span>
                <span className="guide-card-summary">{t('可到指南首頁查看餵食、安全、急症判斷同本地支援等完整資料。')}</span>
                <span className="guide-card-cta" aria-hidden="true">{t('開啟指南首頁')} <Icon name="chevron" size={17} /></span>
              </button>
            )}
          </section>

          <section className="section-block yesterday-block" aria-labelledby="yesterday-heading" data-testid="yesterday-summary">
            <div className="section-heading">
              <div><p className="eyebrow">YESTERDAY | {yesterdayLabel}</p><h2 id="yesterday-heading">{t('昨日紀錄')}</h2></div>
              <span>{t('{0} 項', yesterday.records.length)}</span>
            </div>
            <div className="yesterday-card-grid">
              <button type="button" className="stat-card yesterday-card" data-testid="open-records-yesterday-feed" aria-label={t('查看昨日餵奶紀錄；{0}；共 {1} 次；{2}', yesterdayLabel, yesterday.feeds.length, yesterday.lastFeed ? t('最後 {0}', formatTime(yesterday.lastFeed.occurredAt)) : t('未有紀錄'))} onClick={() => onOpenRecords({ type: 'feed', date: yesterdayDate })}>
                <span className="stat-top"><span className="record-icon tone-peach"><Icon name="bottle" size={19} /></span><span>{t('餵奶')}</span><span className="stat-action" aria-hidden="true"><Icon name="chevron" size={15} /></span></span>
                <strong>{yesterday.feeds.length}<small> {t('次', yesterday.feeds.length)}</small></strong>
                <span className="stat-detail">{yesterday.lastFeed ? t('最後 {0}', formatTime(yesterday.lastFeed.occurredAt)) : t('未有紀錄')}</span>
              </button>
              <button type="button" className="stat-card yesterday-card" data-testid="open-records-yesterday-nappy" aria-label={t('查看昨日尿片紀錄；{0}；共 {1} 塊；{2}', yesterdayLabel, yesterday.nappies.length, yesterdayNappyBreakdown)} onClick={() => onOpenRecords({ type: 'nappy', date: yesterdayDate })}>
                <span className="stat-top"><span className="record-icon tone-sage"><Icon name="nappy" size={19} /></span><span>{t('尿片')}</span><span className="stat-action" aria-hidden="true"><Icon name="chevron" size={15} /></span></span>
                <strong>{yesterday.nappies.length}<small> {t('塊', yesterday.nappies.length)}</small></strong>
                <span className="stat-detail">{yesterdayNappyBreakdown}</span>
              </button>
            </div>
          </section>

          <section className="emergency-strip">
            <div className="emergency-icon"><Icon name="alert" /></div>
            <div><strong>{t('唔肯定 BB 情況？')}</strong><p>{t('生命危險 call 999；急需判斷 call NHS 111。')}</p></div>
            <button onClick={() => onOpenGuide('emergency')} aria-label={t('開啟緊急判斷')}><Icon name="chevron" /></button>
          </section>

        </>
      )}
    </div>
  );
}
