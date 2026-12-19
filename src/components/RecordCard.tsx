import { useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { DEFAULT_LANGUAGE, translator, type Language } from '../i18n/locale';
import type { BabyRecord, RecordType } from '../types';
import { formatTime } from '../lib/date';
import { readDraft } from '../lib/recordDraft';
import { milkIntake } from '../lib/feedVolume';
import {
  calculateStoredMedicineActiveAmount,
  formatMedicineAdministration,
  formatMedicineConcentration,
  formatMedicineNumber,
} from '../lib/medicine';
import { formatWeightKg, isFeedStartDraft, isRecordDraft } from '../lib/records';
import { estimatedSleepEndAt, formatSleepDuration } from '../lib/sleep';
import { Icon, type IconName } from './Icon';

const meta: Record<RecordType, { label: string; icon: IconName; tone: string }> = {
  feed: { label: '餵奶', icon: 'bottle', tone: 'peach' },
  nappy: { label: '尿片', icon: 'nappy', tone: 'sage' },
  temperature: { label: '體溫', icon: 'temperature', tone: 'rose' },
  sleep: { label: '睡眠', icon: 'moon', tone: 'blue' },
  medicine: { label: '藥物', icon: 'medicine', tone: 'gold' },
  weight: { label: '體重', icon: 'weight', tone: 'blue' },
  note: { label: '備註', icon: 'note', tone: 'sage' },
};

const parentNames = new Map([['laukaiwai19', '爸爸'], ['myymon129', '媽咪']]);

export function recordTitle(record: BabyRecord, language: Language = DEFAULT_LANGUAGE, now = Date.now()) {
  const t = translator(language);
  const details = record.details || {};
  const fields = readDraft(record);
  if (fields) {
    const interval = fields.start ? [fields.start, fields.time || '—'].join(' – ') : '';
    const summary = interval || fields.medicineName || (fields.temperature && fields.temperature + ' °C')
      || (fields.weightKg && fields.weightKg + ' kg') || (fields.pouredMl && fields.pouredMl + ' mL');
    return summary || t('待核對');
  }
  if (record.type === 'feed') {
    const method = details.method === 'breast'
      ? '母乳'
      : details.method === 'formula'
        ? '配方奶'
        : details.method === 'expressed'
          ? '泵奶'
          : '餵奶';
    const parts = [t(method)];
    if (details.method === 'breast') {
      const side = details.side === 'left' ? '左邊' : details.side === 'right' ? '右邊' : details.side === 'both' ? '兩邊' : '';
      if (side) parts.push(t(side));
    }
    const amount = details.milk ? milkIntake(details.milk) : details.amountMl;
    if (amount !== undefined) parts.push(`${amount} mL`);
    if (typeof details.durationMinutes === 'number') parts.push(t('{0} 分鐘', details.durationMinutes));
    return parts.join(' | ');
  }
  if (record.type === 'nappy') {
    return t(details.nappyType === 'both'
      ? '濕片＋便便'
      : details.nappyType === 'dirty'
        ? '便便'
        : details.nappyType === 'wet'
          ? '濕片'
          : '尿片');
  }
  if (record.type === 'temperature') {
    const parts = [
      typeof details.valueCelsius === 'number' ? `${details.valueCelsius.toFixed(1)}°C` : '',
      details.measurementSite && t(details.measurementSite),
    ].filter(Boolean);
    return parts.length ? parts.join(' | ') : t('體溫');
  }
  if (record.type === 'sleep') {
    if (typeof details.sleepMinutes !== 'number') return t('睡眠');
    const duration = formatSleepDuration(details.sleepMinutes, t);
    const end = estimatedSleepEndAt(record);
    return end !== undefined && end > now ? t('睡眠時間 {0}', duration) : t('瞓咗 {0}', duration);
  }
  if (record.type === 'medicine') {
    const administration = details.concentration || !isRecordDraft(record)
      ? formatMedicineAdministration(details, language)
      : '';
    const name = details.medicineName || t('藥物');
    return [record.id === 'demo-medicine-1' ? t(name) : name, administration].filter(Boolean).join(' | ');
  }
  if (record.type === 'weight') return typeof details.weightKg === 'number' ? `${formatWeightKg(details.weightKg)} kg` : t('體重');
  return details.note || t('備註');
}

interface RecordCardProps {
  record: BabyRecord;
  now: number;
  compact?: boolean;
  onFinishFeed?: (recordId: string) => Promise<void>;
  onEdit?: (record: BabyRecord) => void;
  onDelete?: (record: BabyRecord) => void;
}

function FinishFeedButton({ onFinish }: { onFinish: () => Promise<void> }) {
  const { t } = useLanguage();
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle');

  const finish = async () => {
    setStatus('saving');
    try {
      await onFinish();
      setStatus('idle');
    } catch {
      setStatus('error');
    }
  };

  return (
    <>
      <button type="button" className="primary-button record-finish-feed" disabled={status === 'saving'} onClick={finish}>
        {status === 'saving' ? t('儲存中…') : t('結束飲奶')}
      </button>
      {status === 'error' && <span className="feed-action-error" role="alert">{t('未能儲存紀錄，請檢查網絡後再試。')}</span>}
    </>
  );
}

export function RecordCard({ record, now, compact, onFinishFeed, onEdit, onDelete }: RecordCardProps) {
  const { language, t } = useLanguage();
  const item = meta[record.type] || meta.note;
  const label = t(item.label);
  const details = record.details || {};
  const demo = record.id.startsWith('demo-');
  const author = record.createdByLabel || '家庭成員';
  const parentName = parentNames.get(author.trim().toLowerCase());
  const draft = isRecordDraft(record, now);
  const fields = readDraft(record);
  const feeding = isFeedStartDraft(record);
  const estimatedEnd = estimatedSleepEndAt(record);
  const displayedTime = fields ? fields.time || '—' : formatTime(estimatedEnd ?? record.occurredAt);
  const medicineConcentration = record.type === 'medicine'
    ? formatMedicineConcentration(details, language)
    : '';
  const medicineActiveAmount = record.type === 'medicine'
    ? calculateStoredMedicineActiveAmount(details)
    : null;
  const medicineDetail = [
    medicineConcentration,
    medicineActiveAmount
      ? t('實際劑量：{0} {1}', formatMedicineNumber(medicineActiveAmount.amount), medicineActiveAmount.unit)
      : '',
  ].filter(Boolean).join(' | ');
  return (
    <article
      className={`record-card ${compact ? 'compact' : ''}`}
      data-record-id={record.id}
      data-record-type={record.type}
      data-record-status={draft ? 'draft' : 'complete'}
    >
      <div className={`record-icon tone-${item.tone}`}><Icon name={item.icon} size={20} /></div>
      <div className="record-copy">
        <div className="record-heading">
          <span>{label}</span> <span aria-hidden="true">|</span> <time>{feeding ? t('開始 {0}', displayedTime) : displayedTime}</time>
        </div>
        <div className="record-title-row">
          <strong>{recordTitle(record, language, now)}</strong>
          {feeding && onFinishFeed
            ? <FinishFeedButton onFinish={() => onFinishFeed(record.id)} />
            : draft && estimatedEnd === undefined && <span className="record-draft-badge">{t(record.localDraft ? '本機草稿' : fields ? '草稿' : '待補資料')}</span>}
        </div>
        {!compact && medicineDetail && <p>{medicineDetail}</p>}
        {!compact && record.type === 'nappy' && details.stoolColour && (
          <p>{t('便便顏色：{0}', demo ? t(details.stoolColour) : details.stoolColour)}</p>
        )}
        {!compact && fields?.note && <p>{fields.note}</p>}
        {!compact && !fields && record.type !== 'note' && details.note && <p>{demo ? t(details.note) : details.note}</p>}
        {!compact && <small>{parentName ? t('由{0}記錄', t(parentName)) : t('由 {0} 記錄', demo || author === '家庭成員' ? t(author) : author)}</small>}
      </div>
      {(onEdit || onDelete) && (
        <div className="record-actions">
          {onEdit && (
            <button type="button" className="icon-button record-edit" onClick={() => onEdit(record)} aria-label={t('編輯 {0} 紀錄', label)}>
              <Icon name="edit" size={18} />
            </button>
          )}
          {onDelete && (
            <button type="button" className="icon-button record-delete" onClick={() => onDelete(record)} aria-label={t('刪除 {0} 紀錄', label)}>
              <Icon name="trash" size={18} />
            </button>
          )}
        </div>
      )}
    </article>
  );
}
