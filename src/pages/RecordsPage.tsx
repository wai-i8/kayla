import { useLanguage } from '../i18n/LanguageProvider';
import { useMemo, useState } from 'react';
import type { BabyRecord, RecordFilter, RecordType } from '../types';
import { dateInputValue, formatLongDate, inputsToTimestamp, startOfUkDay } from '../lib/date';
import { recordDisplayTime } from '../lib/records';
import { Icon } from '../components/Icon';
import { RecordCard } from '../components/RecordCard';
import { FeedVolumeChart } from '../components/FeedVolumeChart';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useSleepClock } from '../hooks/useSleepClock';

interface RecordsPageProps {
  records: BabyRecord[];
  filter: RecordFilter;
  onFilterChange: (filter: RecordFilter) => void;
  currentUserId: string;
  canManageAll: boolean;
  onAdd: () => void;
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

export function RecordsPage({ records, filter, onFilterChange, currentUserId, canManageAll, onAdd, onEdit, onDelete }: RecordsPageProps) {
  const { language, t } = useLanguage();
  const now = useSleepClock(records);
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
      <header className="page-header">
        <div><p className="eyebrow">FAMILY LOG</p><h1>{t('日常紀錄')}</h1><p>{t('所有照顧者輸入會按時間排列。')}</p></div>
        <button className="primary-button desktop-action" onClick={onAdd}><Icon name="plus" size={18} />{t('新增紀錄')}</button>
      </header>

      <div className="filter-scroller" role="group" aria-label={t('篩選紀錄')}>
        {filters.map((item) => <button key={item.value} type="button" data-testid={`records-filter-${item.value}`} className={filter.type === item.value ? 'active' : ''} aria-pressed={filter.type === item.value} onClick={() => onFilterChange({ ...filter, type: item.value })}>{t(item.label)}</button>)}
      </div>

      {filter.date && (
        <div className="active-date-filter" data-testid="records-date-filter" data-date={filter.date} aria-label={t('已套用日期篩選')}>
          <span role="status"><Icon name="calendar" size={17} /><span><small>{t('只顯示')}</small><strong>{activeDateLabel}</strong></span></span>
          <button type="button" onClick={() => onFilterChange({ ...filter, date: null })}>{t('清除日期')}</button>
        </div>
      )}

      {filter.type === 'feed' && (
        <FeedVolumeChart key={filter.date ?? 'history'} records={records} initialDate={filter.date} />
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
                onEdit={canManage ? onEdit : undefined}
                onDelete={canManage ? (item) => { setDeleteError(''); setDeleting(item); } : undefined}
              />
            );
          })}</div>
        </section>
      )) : (
        <div className="large-empty"><span className="large-empty-icon"><Icon name="records" size={30} /></span><h2>{t('未有相關紀錄')}</h2><p>{hasActiveFilter ? t('呢個篩選暫時未有紀錄，可以清除篩選再睇全部。') : t('新增紀錄後，所有家庭成員都可以喺呢度睇到。')}</p><button className="primary-button" onClick={hasActiveFilter ? () => onFilterChange({ type: 'all', date: null }) : onAdd}>{hasActiveFilter ? t('清除篩選') : t('記低第一項')}</button></div>
      )}

      {deleting && (
        <div className="modal-backdrop delete-backdrop" role="presentation">
          <section ref={deleteDialogRef} className="confirm-dialog" role="alertdialog" aria-modal="true" aria-label={t('確認刪除紀錄')}>
            <span className="confirm-icon"><Icon name="trash" /></span><h2>{t('刪除呢項紀錄？')}</h2><p>{t('刪除後無法復原。如果只係時間或內容錯誤，可以取消後使用編輯。')}</p>
            {deleteError && <div className="form-error delete-error" role="alert">{t(deleteError)}</div>}
            <div className="confirm-actions"><button className="secondary-button" onClick={closeDeleteDialog} disabled={deleteBusy}>{t('取消')}</button><button className="danger-button" onClick={confirmDelete} disabled={deleteBusy}>{deleteBusy ? t('刪除中…') : t('確認刪除')}</button></div>
          </section>
        </div>
      )}
    </div>
  );
}
