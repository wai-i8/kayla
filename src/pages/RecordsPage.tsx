import { useLanguage } from '../i18n/LanguageProvider';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BabyProfile, BabyRecord, RecordFilter, RecordType } from '../types';
import { dateInputValue, formatLongDate, formatTime, inputsToTimestamp, startOfUkDay } from '../lib/date';
import { getFeedTimes, getRecentFeedTotals } from '../lib/feedVolume';
import { recordDisplayTime } from '../lib/records';
import { readDraft } from '../lib/recordDraft';
import { Icon } from '../components/Icon';
import { StepInput } from '../components/StepInput';
import { RecordCard } from '../components/RecordCard';
import { FeedVolumeChart } from '../components/FeedVolumeChart';
import { WeightChart } from '../components/WeightChart';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useRecordClock } from '../hooks/useRecordClock';

interface RecordsPageProps {
  profile: BabyProfile | null;
  records: BabyRecord[];
  filter: RecordFilter;
  onFilterChange: (filter: RecordFilter) => void;
  currentUserId: string;
  canManageAll: boolean;
  onAdd: () => void;
  onStartFeed: (amount: string) => Promise<void>;
  pendingFeed?: BabyRecord;
  onFinishFeed: (recordId: string) => Promise<void>;
  onEdit: (record: BabyRecord) => void;
  onDelete: (id: string) => Promise<void>;
}

const filters: Array<{ value: 'all' | RecordType; label: string }> = [
  { value: 'all', label: '所有類型' },
  { value: 'feed', label: '餵奶' },
  { value: 'nappy', label: '尿片' },
  { value: 'temperature', label: '體溫' },
  { value: 'sleep', label: '睡眠' },
  { value: 'medicine', label: '藥物' },
  { value: 'weight', label: '體重' },
  { value: 'note', label: '備註' },
];

function RecordsFeedSummary({ records, now, onStartFeed, pendingFeed, onFinishFeed }: {
  records: BabyRecord[];
  now: number;
  onStartFeed: RecordsPageProps['onStartFeed'];
  pendingFeed?: BabyRecord;
  onFinishFeed: RecordsPageProps['onFinishFeed'];
}) {
  const { t } = useLanguage();
  const times = getFeedTimes(records, now);
  const [feedStatus, setFeedStatus] = useState<'idle' | 'saving' | 'started' | 'finished' | 'error'>('idle');
  const [editedAmount, setEditedAmount] = useState<string | null>(null);
  const busy = useRef(false);
  const lastAmount = records
    .filter(record => record.type === 'feed' && !readDraft(record) && record.details.amountMl !== undefined)
    .sort((a, b) => recordDisplayTime(b) - recordDisplayTime(a))[0]?.details.amountMl;
  const feedAmount = editedAmount ?? String(lastAmount ?? '');

  const toggleFeed = async () => {
    if (busy.current) return;
    busy.current = true;
    setFeedStatus('saving');
    try {
      if (pendingFeed) {
        await onFinishFeed(pendingFeed.id);
        setFeedStatus('finished');
      } else {
        await onStartFeed(feedAmount);
        setEditedAmount(null);
        setFeedStatus('started');
      }
    } catch {
      setFeedStatus('error');
    } finally {
      busy.current = false;
    }
  };

  return (
    <div className="records-feed-summary">
      <dl className="records-feed-totals">
        <div className="records-next-feed">
          <dt><Icon name="bottle" size={14} />{t('下次餵奶')}</dt>
          <dd>{times ? formatTime(times.nextFeedAt) : '—'}</dd>
        </div>
        {getRecentFeedTotals(records, now).map(({ hours, amountMl }) => (
          <div key={hours}>
            <dt>{t('近 {0} 小時', hours)}</dt>
            <dd>{amountMl} <small>mL</small></dd>
          </div>
        ))}
      </dl>
      <form noValidate className="records-feed-actions" onSubmit={event => { event.preventDefault(); void toggleFeed(); }}>
        {pendingFeed ? (
          <span className="records-feed-amount">{pendingFeed.details.amountMl ?? '—'} mL</span>
        ) : (
          <StepInput type="number" label={t('奶量（mL，可留空）')} compactUnit="mL" placeholder="—"
            min={1} max={1000} allowTenths value={feedAmount} onChange={setEditedAmount} disabled={feedStatus === 'saving'} />
        )}
        <button type="submit" className="primary-button records-feed-button" disabled={feedStatus === 'saving'}>
          {feedStatus === 'saving' ? t('儲存中…') : pendingFeed ? t('結束餵奶') : t('開始餵奶')}
        </button>
      </form>
      <span className="sr-only" role="status">
        {feedStatus === 'started' && t('已記低餵奶開始時間')}
        {feedStatus === 'finished' && t('已記低餵奶結束時間')}
      </span>
      {feedStatus === 'error' && <span className="feed-action-error" role="alert">{t('未能儲存紀錄，請檢查網絡後再試。')}</span>}
    </div>
  );
}
export function RecordsPage({ profile, records, filter, onFilterChange, currentUserId, canManageAll, onAdd, onStartFeed, pendingFeed, onFinishFeed, onEdit, onDelete }: RecordsPageProps) {
  const { language, t } = useLanguage();
  const showFeeds = filter.type === 'all' || filter.type === 'feed';
  const now = useRecordClock(records, showFeeds);
  const [showChart, setShowChart] = useState(false);
  const filterBar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // The chart button reduces the space available to the filters on phones.
    const bar = filterBar.current;
    const active = bar?.querySelector('button.active');
    if (!bar || !active) return;
    const bounds = bar.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.right > bounds.right) bar.scrollLeft += item.right - bounds.right;
    if (item.left < bounds.left) bar.scrollLeft -= bounds.left - item.left;
  }, [filter.type, language]);
  const [deleting, setDeleting] = useState<BabyRecord | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const closeDeleteDialog = () => {
    setDeleting(null);
    setDeleteError('');
  };
  const deleteDialogRef = useDialogFocus(Boolean(deleting), closeDeleteDialog, !deleteBusy);

  const grouped = useMemo(() => {
    const ordered = records
      .filter((record) => filter.type === 'all' || record.type === filter.type)
      .map((record) => ({ record, time: recordDisplayTime(record) }))
      .sort((a, b) => b.time - a.time);
    const groups = new Map<string, BabyRecord[]>();
    for (const { record, time } of ordered) {
      const key = dateInputValue(time);
      if (filter.date && key !== filter.date) continue;
      groups.set(key, [...(groups.get(key) || []), record]);
    }
    return [...groups.entries()];
  }, [records, filter.type, filter.date]);
  const todayDate = dateInputValue(now);
  const yesterdayDate = dateInputValue(startOfUkDay(-1, now));
  const activeDateLabel = filter.date
    ? `${filter.date === yesterdayDate ? t('昨日 | ') : ''}${formatLongDate(inputsToTimestamp(filter.date, '12:00'), language)}`
    : '';
  const hasActiveFilter = filter.type !== 'all' || filter.date !== null;

  const changeFilter = (next: RecordFilter) => {
    if (next.type !== filter.type || next.date !== filter.date) setShowChart(false);
    onFilterChange(next);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await onDelete(deleting.id);
      closeDeleteDialog();
    } catch {
      setDeleteError('未能刪除，可能係帳戶權限或網絡問題。');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="page records-page">
      <header className="records-toolbar">
        <h1 className="sr-only">{t('日常紀錄')}</h1>
        <div className="filter-scroller" ref={filterBar} role="group" aria-label={t('篩選紀錄')}>
          {filters.map((item) => <button key={item.value} type="button" data-testid={`records-filter-${item.value}`} className={filter.type === item.value ? 'active' : ''} aria-pressed={filter.type === item.value} onClick={() => changeFilter({ ...filter, type: item.value })}>{t(item.label)}</button>)}
        </div>
        {(filter.type === 'feed' || filter.type === 'weight') && (
          <button type="button" className="secondary-button feed-volume-toggle" aria-expanded={showChart} aria-controls={filter.type === 'feed' ? 'feed-volume-chart' : 'weight-chart'} onClick={() => setShowChart((open) => !open)}>
            <Icon name={filter.type === 'feed' ? 'bottle' : 'weight'} size={17} />{filter.type === 'feed' ? t('奶量走勢') : t('體重走勢')}
          </button>
        )}
        <button className="primary-button desktop-action" onClick={onAdd}><Icon name="plus" size={18} />{t('新增紀錄')}</button>
      </header>

      {filter.date && (
        <div className="active-date-filter" data-testid="records-date-filter" data-date={filter.date} aria-label={t('已套用日期篩選')}>
          <span role="status"><Icon name="calendar" size={17} /><span><small>{t('只顯示')}</small><strong>{activeDateLabel}</strong></span></span>
          <button type="button" onClick={() => changeFilter({ ...filter, date: null })}>{t('清除日期')}</button>
        </div>
      )}

      {showFeeds && (!filter.date || filter.date === todayDate) && (
        <RecordsFeedSummary records={records} now={now} onStartFeed={onStartFeed} pendingFeed={pendingFeed} onFinishFeed={onFinishFeed} />
      )}

      {filter.type === 'feed' && (
        <div id="feed-volume-chart" hidden={!showChart}>
          <FeedVolumeChart key={filter.date ?? 'history'} records={records} initialDate={filter.date} />
        </div>
      )}

      {filter.type === 'weight' && (
        <div id="weight-chart" hidden={!showChart}>
          <WeightChart key={filter.date ?? 'history'} records={records} profile={profile} until={filter.date} />
        </div>
      )}

      {grouped.length ? grouped.map(([date, items]) => (
        <section className="record-day" key={date} data-date={date}>
          <div className="day-heading"><h2>{date === todayDate ? t('今日') : date === yesterdayDate ? t('昨日') : formatLongDate(inputsToTimestamp(date, '12:00'), language)}</h2><span>{t('{0} 項', items.length)}</span></div>
          <div className="record-list">{items.map((record) => {
            const canManage = canManageAll || record.createdBy === currentUserId;
            return (
              <RecordCard
                key={record.id}
                record={record}
                now={now}
                onFinishFeed={canManage ? onFinishFeed : undefined}
                onEdit={canManage ? onEdit : undefined}
                onDelete={canManage ? (item) => { setDeleteError(''); setDeleting(item); } : undefined}
              />
            );
          })}</div>
        </section>
      )) : (
        <div className="large-empty"><span className="large-empty-icon"><Icon name="records" size={30} /></span><h2>{t('未有相關紀錄')}</h2><p>{hasActiveFilter ? t('呢個篩選暫時未有紀錄，可以清除篩選再睇全部。') : t('新增紀錄後，所有家庭成員都可以喺呢度睇到。')}</p><button className="primary-button" onClick={hasActiveFilter ? () => changeFilter({ type: 'all', date: null }) : onAdd}>{hasActiveFilter ? t('清除篩選') : t('記低第一項')}</button></div>
      )}

      {deleting && (
        <div className="modal-backdrop delete-backdrop" role="presentation">
          <section ref={deleteDialogRef} className="confirm-dialog" role="alertdialog" aria-modal="true" aria-label={t('確認刪除紀錄')}>
            <span className="confirm-icon"><Icon name="trash" /></span><h2>{t(deleting.localDraft ? '確定刪除呢份本機草稿？' : '刪除呢項紀錄？')}</h2><p>{t('刪除後無法復原。如果只係時間或內容錯誤，可以取消後使用編輯。')}</p>
            {deleteError && <div className="form-error delete-error" role="alert">{t(deleteError)}</div>}
            <div className="confirm-actions"><button className="secondary-button" onClick={closeDeleteDialog} disabled={deleteBusy}>{t('取消')}</button><button className="danger-button" onClick={confirmDelete} disabled={deleteBusy}>{deleteBusy ? t('刪除中…') : t('確認刪除')}</button></div>
          </section>
        </div>
      )}
    </div>
  );
}
