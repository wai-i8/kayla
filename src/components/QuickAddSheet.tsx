import { useLanguage } from '../i18n/LanguageProvider';
import { LocalizedError, translator, translateError, type Language } from '../i18n/locale';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { dateInputValue, inputsToTimestamp, intervalStartAt, minutesSinceLocalTime, timeInputValue } from '../lib/date';
import type {
  BabyRecord,
  MedicineActiveUnit,
  MedicineAdministrationUnit,
  MedicineQuickValue,
  NewRecordInput,
  QuickOption,
  QuickOptionField,
  QuickOptionsByField,
  RecordType,
} from '../types';
import {
  calculateMedicineActiveAmount,
  calculateStoredMedicineActiveAmount,
  canonicalMedicineConcentration,
  formatMedicineAdministration,
  formatMedicineConcentration,
  formatMedicineNumber,
  hasStructuredMedicineValue,
  parseMedicineConcentration,
} from '../lib/medicine';
import { isMedicineQuickValue, noteParts, toggleNoteOption } from '../lib/quickOptions';
import { draftInput, formTimestamp, readDraft } from '../lib/recordDraft';
import { isFeedStartDraft } from '../lib/records';
import { milkIntake, storedDetails } from '../lib/feedVolume';
import { estimatedSleepEndAt, formatSleepDuration } from '../lib/sleep';
import { Icon, type IconName } from './Icon';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { RememberedField } from './RememberedField';
import { StepInput } from './StepInput';

interface QuickAddSheetProps {
  open: boolean;
  initialType?: RecordType;
  onClose: () => void;
  onSave: (record: NewRecordInput, existing: BabyRecord | undefined, fallback: NewRecordInput) => Promise<void>;
  editingRecord?: BabyRecord | null;
  quickOptions: QuickOptionsByField;
  onDeleteQuickOption: (field: QuickOptionField, id: string) => Promise<void>;
}

const options: Array<{ type: RecordType; label: string; icon: IconName; tone: string }> = [
  { type: 'feed', label: '餵奶', icon: 'bottle', tone: 'peach' },
  { type: 'nappy', label: '尿片', icon: 'nappy', tone: 'sage' },
  { type: 'temperature', label: '體溫', icon: 'temperature', tone: 'rose' },
  { type: 'sleep', label: '睡眠', icon: 'moon', tone: 'blue' },
  { type: 'medicine', label: '藥物', icon: 'medicine', tone: 'gold' },
  { type: 'weight', label: '體重', icon: 'weight', tone: 'blue' },
  { type: 'note', label: '備註', icon: 'note', tone: 'sage' },
];

function medicineOptionLabel(option: QuickOption, language: Language) {
  if (!isMedicineQuickValue(option.value)) return translator(language)('已儲存藥物');
  const concentration = formatMedicineConcentration(option.value, language);
  const administration = formatMedicineAdministration(option.value, language);
  const activeAmount = calculateStoredMedicineActiveAmount(option.value);
  const summary = [option.value.medicineName, concentration, administration].filter(Boolean).join(' | ');
  return activeAmount
    ? `${summary} → ${formatMedicineNumber(activeAmount.amount)} ${activeAmount.unit}`
    : summary;
}

const noteFieldByType: Record<RecordType, QuickOptionField> = {
  feed: 'feedNote',
  nappy: 'nappyNote',
  temperature: 'temperatureNote',
  sleep: 'sleepNote',
  medicine: 'medicineNote',
  weight: 'weightNote',
  note: 'noteContent',
};

function numberInputValue(value: number | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
}

export function QuickAddSheet({
  open,
  initialType,
  onClose,
  onSave,
  editingRecord = null,
  quickOptions,
  onDeleteQuickOption,
}: QuickAddSheetProps) {
  const { language, t } = useLanguage();
  const [type, setType] = useState<RecordType | null>(null);
  const [date, setDate] = useState(dateInputValue());
  const [time, setTime] = useState(timeInputValue());
  const [method, setMethod] = useState<'breast' | 'formula' | 'expressed' | ''>('');
  const [side, setSide] = useState<'left' | 'right' | 'both' | ''>('');
  const [pouredMl, setPouredMl] = useState('');
  const [topUpMl, setTopUpMl] = useState('0');
  const [leftoverMl, setLeftoverMl] = useState('0');
  const [nappyType, setNappyType] = useState<'wet' | 'dirty' | 'both' | ''>('');
  const [stoolColour, setStoolColour] = useState('');
  const [temperature, setTemperature] = useState('');
  const [measurementSite, setMeasurementSite] = useState('');
  const [recordStart, setRecordStart] = useState<{ time: string; durationMinutes?: number }>({ time: '' });
  const [medicineName, setMedicineName] = useState('');
  const [medicineConcentrationAmount, setMedicineConcentrationAmount] = useState('');
  const [medicineConcentrationUnit, setMedicineConcentrationUnit] = useState<MedicineActiveUnit>('mg');
  const [medicineConcentrationPerAmount, setMedicineConcentrationPerAmount] = useState('');
  const [medicineConcentrationPerUnit, setMedicineConcentrationPerUnit] = useState<MedicineAdministrationUnit>('mL');
  const [medicineAmount, setMedicineAmount] = useState('');
  const [medicineAmountUnit, setMedicineAmountUnit] = useState<MedicineAdministrationUnit>('mL');
  const [legacyMedicineNotice, setLegacyMedicineNotice] = useState<string | LocalizedError>('');
  const [weightKg, setWeightKg] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const titleId = useId();
  const isEditing = Boolean(editingRecord);
  const activeType = editingRecord?.type || type;
  const isFeed = activeType === 'feed';
  const hasInterval = isFeed || activeType === 'sleep';
  const feedDraftStartedAt = editingRecord && isFeedStartDraft(editingRecord) ? editingRecord.occurredAt : undefined;
  const showAmount = activeType === 'feed' && (method === 'formula' || method === 'expressed');

  const resetDetails = () => {
    setMethod('');
    setSide('');
    setPouredMl('');
    setTopUpMl('0');
    setLeftoverMl('0');
    setNappyType('');
    setStoolColour('');
    setTemperature('');
    setMeasurementSite('');
    setRecordStart({ time: '' });
    setMedicineName('');
    setMedicineConcentrationAmount('');
    setMedicineConcentrationUnit('mg');
    setMedicineConcentrationPerAmount('');
    setMedicineConcentrationPerUnit('mL');
    setMedicineAmount('');
    setMedicineAmountUnit('mL');
    setLegacyMedicineNotice('');
    setWeightKg('');
    setNote('');
  };

  const resetForm = () => {
    setType(null);
    setDate(dateInputValue());
    setTime(timeInputValue());
    resetDetails();
    setError('');
    setSaving(false);
  };

  const resetAndClose = () => {
    resetForm();
    onClose();
  };
  const dialogRef = useDialogFocus(open, resetAndClose, !saving);

  const selectType = (nextType: RecordType) => {
    resetDetails();
    const now = Date.now();
    setDate(dateInputValue(now));
    setTime(nextType === 'sleep' ? '' : timeInputValue(now));
    if (nextType === 'sleep') setRecordStart({ time: timeInputValue(now) });
    setType(nextType);
    setError('');
    if (nextType === 'feed') setMethod('formula');
  };

  useEffect(() => {
    if (!open) return;
    resetForm();
    if (initialType && !editingRecord) selectType(initialType);
    if (editingRecord) {
      const draft = readDraft(editingRecord);
      if (draft) {
        setType(editingRecord.type);
        if (feedDraftStartedAt === undefined) {
          setDate(draft.date);
          setTime(draft.time);
        }
        setRecordStart({ time: draft.start ?? '', durationMinutes: draft.duration });
        setMethod(draft.method ?? '');
        setSide(draft.side ?? '');
        setPouredMl(draft.pouredMl ?? '');
        setTopUpMl(draft.topUpMl ?? '0');
        setLeftoverMl(draft.leftoverMl ?? '0');
        setNappyType(draft.nappyType ?? '');
        setStoolColour(draft.stoolColour ?? '');
        setTemperature(draft.temperature ?? '');
        setMeasurementSite(draft.measurementSite ?? '');
        setMedicineName(draft.medicineName ?? '');
        setMedicineConcentrationAmount(draft.medicineConcentrationAmount ?? '');
        setMedicineConcentrationUnit(draft.medicineConcentrationUnit ?? 'mg');
        setMedicineConcentrationPerAmount(draft.medicineConcentrationPerAmount ?? '');
        setMedicineConcentrationPerUnit(draft.medicineConcentrationPerUnit ?? 'mL');
        setMedicineAmount(draft.medicineAmount ?? '');
        setMedicineAmountUnit(draft.medicineAmountUnit ?? 'mL');
        setWeightKg(draft.weightKg ?? '');
        setNote(draft.note ?? '');
        return;
      }
      const details = editingRecord.details;
      const recordedTime = estimatedSleepEndAt(editingRecord) ?? editingRecord.occurredAt;
      setType(editingRecord.type);
      if (feedDraftStartedAt !== undefined) {
        setRecordStart({ time: timeInputValue(feedDraftStartedAt) });
      } else {
        setDate(dateInputValue(recordedTime));
        setTime(timeInputValue(recordedTime));
      }
      if (editingRecord.type === 'feed') {
        setMethod(details.method ?? 'formula');
        setPouredMl(numberInputValue(details.milk?.pouredMl ?? details.amountMl));
        setTopUpMl(String(details.milk?.topUpMl ?? 0));
        setLeftoverMl(String(details.milk?.leftoverMl ?? 0));
      }
      setSide(details.side || '');
      setNappyType(details.nappyType || '');
      setStoolColour(details.stoolColour || '');
      setTemperature(numberInputValue(details.valueCelsius));
      setMeasurementSite(details.measurementSite || '');
      const savedDuration = editingRecord.type === 'feed' ? details.durationMinutes : editingRecord.type === 'sleep' ? details.sleepMinutes : undefined;
      if (typeof savedDuration === 'number' && savedDuration >= 1 && savedDuration <= 1440) {
        setRecordStart({
          time: timeInputValue(intervalStartAt(recordedTime, savedDuration)),
          durationMinutes: savedDuration,
        });
      }
      setMedicineName(details.medicineName || '');
      setMedicineAmount(numberInputValue(details.doseMl));
      setWeightKg(numberInputValue(details.weightKg));
      setNote(details.note || '');

      const parsedConcentration = parseMedicineConcentration(details.concentration);
      if (parsedConcentration) {
        setMedicineConcentrationAmount(String(parsedConcentration.medicineConcentrationAmount));
        setMedicineConcentrationUnit(parsedConcentration.medicineConcentrationUnit);
        setMedicineConcentrationPerAmount(String(parsedConcentration.medicineConcentrationPerAmount));
        setMedicineConcentrationPerUnit(parsedConcentration.medicineConcentrationPerUnit);
        setMedicineAmountUnit(parsedConcentration.medicineConcentrationPerUnit);
      } else if (details.concentration) {
        setLegacyMedicineNotice(new LocalizedError('舊濃度「{0}」未能自動拆分，請照藥物標籤重新填寫。', [details.concentration]));
      }
    }
    setError('');
  }, [open, initialType, editingRecord?.id]);

  if (!open) return null;

  const previousEnd = hasInterval && editingRecord && !readDraft(editingRecord) && feedDraftStartedAt === undefined
    ? (estimatedSleepEndAt(editingRecord) ?? editingRecord.occurredAt)
    : undefined;
  const endUnchanged = previousEnd !== undefined
    && date === dateInputValue(previousEnd)
    && time === timeInputValue(previousEnd);
  const intervalEnd = hasInterval && /^\d{4}-\d{2}-\d{2}$/.test(date) && time
    ? (endUnchanged ? previousEnd : inputsToTimestamp(date, time))
    : undefined;
  const validEnd = intervalEnd !== undefined && Number.isFinite(intervalEnd) && dateInputValue(intervalEnd) === date && timeInputValue(intervalEnd) === time;
  const usesSavedFeedStart = feedDraftStartedAt !== undefined && recordStart.time === timeInputValue(feedDraftStartedAt);
  const intervalMinutes = validEnd && recordStart.time
    ? (recordStart.durationMinutes ?? (usesSavedFeedStart
      ? Math.floor(intervalEnd / 60_000) - Math.floor(feedDraftStartedAt / 60_000)
      : minutesSinceLocalTime(intervalEnd, recordStart.time)))
    : undefined;
  const validDuration = intervalMinutes !== undefined && intervalMinutes >= 1 && intervalMinutes <= (isFeed ? 300 : 1440);
  const overnight = validDuration && intervalEnd !== undefined && dateInputValue(intervalStartAt(intervalEnd, intervalMinutes)) !== date;
  const poured = pouredMl ? Number(pouredMl) : undefined;
  const topUp = Number(topUpMl);
  const leftover = Number(leftoverMl);
  const totalPoured = poured === undefined ? undefined : Number((poured + topUp).toFixed(1));
  const validVolume = poured !== undefined && poured >= 1 && poured <= 1000
    && topUp >= 0 && topUp <= 1000 && totalPoured !== undefined && leftover >= 0 && leftover <= totalPoured;
  const milk = validVolume ? { pouredMl: poured, topUpMl: topUp, leftoverMl: leftover } : undefined;
  const drunk = milk && milkIntake(milk);

  const buildRecord = (recordType: RecordType, now: number): NewRecordInput | undefined => {
    if (hasInterval && !validEnd) return;
    if (note.length > 1000 || (recordType === 'nappy' && stoolColour.length > 80)
      || (recordType === 'medicine' && medicineName.length > 120)) return;
    const recordTime = intervalEnd ?? formTimestamp(date, time);
    if (!Number.isFinite(recordTime) || recordTime < Date.UTC(2020, 0, 1) || (recordType !== 'sleep' && recordTime > now)) return;

    const details: NewRecordInput['details'] = {};
    const estimatedSleep = recordType === 'sleep' && recordTime > now;
    let occurredAt = recordTime;
    if (note.trim()) details.note = note.trim();

    if (recordType === 'feed') {
      if (method) details.method = method;
      if (method === 'breast' && side) details.side = side;

      if (recordStart.time) {
        if (!validDuration) return;
        details.durationMinutes = intervalMinutes;
      }

      if (showAmount) {
        if ((poured !== undefined || topUp !== 0 || leftover !== 0) && !validVolume) return;
        if (drunk !== undefined) {
          if (drunk > 1000 || (drunk > 0 && drunk < 1)) return;
          details.milk = milk;
          if (drunk >= 1) details.amountMl = drunk;
          if ((storedDetails(details).note?.length ?? 0) > 1000) return;
        }
      }
    }
    if (recordType === 'nappy') {
      if (nappyType) details.nappyType = nappyType;
      if ((nappyType === 'dirty' || nappyType === 'both') && stoolColour.trim()) {
        details.stoolColour = stoolColour.trim();
      }
    }
    if (recordType === 'temperature') {
      const temperatureText = temperature.trim();
      if (temperatureText) {
        const value = Number(temperatureText);
        if (!Number.isFinite(value) || value < 30 || value > 45) return;
        details.valueCelsius = value;
      }
      if (measurementSite) details.measurementSite = measurementSite;
    }
    if (recordType === 'sleep' && recordStart.time) {
      if (!validDuration) return;
      details.sleepMinutes = intervalMinutes;
    }
    if (estimatedSleep) {
      if (!validDuration) return;
      occurredAt = intervalStartAt(recordTime, intervalMinutes);
      if (occurredAt > now) return;
    }
    if (recordType === 'medicine') {
      const hasAnyMedicineDetails = Boolean(
        medicineName.trim()
        || medicineConcentrationAmount.trim()
        || medicineConcentrationPerAmount.trim()
        || medicineAmount.trim()
        || medicineConcentrationUnit !== 'mg' || medicineAmountUnit !== 'mL' || medicineConcentrationPerUnit !== 'mL',
      );
      if (hasAnyMedicineDetails) {
        if (!medicineName.trim()) return;
        if (!hasStructuredMedicineValue(currentMedicineValue) || medicineConcentrationPerUnit !== medicineAmountUnit) return;
        details.medicineName = medicineName.trim();
        details.concentration = canonicalMedicineConcentration(currentMedicineValue);
        if (!parseMedicineConcentration(details.concentration)) return;
        // Keep the established key so current live Database Rules and old clients remain compatible.
        details.doseMl = currentMedicineValue.medicineAmount;
      }
    }
    if (recordType === 'weight') {
      const weightText = weightKg.trim();
      if (weightText) {
        const weight = Number(weightText);
        if (!Number.isFinite(weight) || weight < 0.3 || weight > 30) return;
        details.weightKg = weight;
      }
    }

    return { type: recordType, occurredAt, details, status: estimatedSleep ? 'draft' : undefined };
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeType || saving) return;
    const now = Date.now();
    const valid = event.currentTarget.checkValidity() && buildRecord(activeType, now);
    const draft = draftInput(activeType, {
      date, time, note,
      ...(hasInterval && { start: recordStart.time, duration: recordStart.durationMinutes }),
      ...(isFeed && { method, side, pouredMl, topUpMl, leftoverMl }),
      ...(activeType === 'nappy' && { nappyType, stoolColour }),
      ...(activeType === 'temperature' && { temperature, measurementSite }),
      ...(activeType === 'medicine' && {
        medicineName, medicineConcentrationAmount, medicineConcentrationUnit,
        medicineConcentrationPerAmount, medicineConcentrationPerUnit, medicineAmount, medicineAmountUnit,
      }),
      ...(activeType === 'weight' && { weightKg }),
    }, now);
    setSaving(true);
    setError('');
    try {
      await onSave(valid || draft, editingRecord ?? undefined, draft);
      resetAndClose();
    } catch {
      setError('未能儲存本機草稿，請檢查瀏覽器儲存空間。');
      setSaving(false);
    }
  };

  const selected = options.find((option) => option.type === activeType);
  const selectedNotes = noteParts(note);
  const currentMedicineValue = {
    medicineConcentrationAmount: Number(medicineConcentrationAmount),
    medicineConcentrationUnit,
    medicineConcentrationPerAmount: Number(medicineConcentrationPerAmount),
    medicineConcentrationPerUnit,
    medicineAmount: Number(medicineAmount),
    medicineAmountUnit,
  };
  const selectedMedicinePreset: MedicineQuickValue | undefined = medicineName.trim() && hasStructuredMedicineValue(currentMedicineValue)
    ? {
        medicineName: medicineName.trim(),
        concentration: canonicalMedicineConcentration(currentMedicineValue),
        doseMl: currentMedicineValue.medicineAmount,
      }
    : undefined;
  const actualMedicineAmount = calculateMedicineActiveAmount(currentMedicineValue);

  return (
    <div className="modal-backdrop quick-add-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !saving && resetAndClose()}>
      <section ref={dialogRef} className="quick-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid="quick-add-sheet" data-record-type={activeType || 'picker'}>
        <div className="sheet-handle" />
        <header className="sheet-header">
          {activeType && !isEditing && (
            <button className="icon-button sheet-back" type="button" aria-label={t('返回')} onClick={() => { resetDetails(); setType(null); setError(''); }}>
              <Icon name="chevron" />
            </button>
          )}
          <h2 id={titleId}>{activeType ? t('{0}{1}紀錄', isEditing ? t('編輯') : t('新增'), t(selected?.label || '')) : t('想記低咩？')}</h2>
          <button className="icon-button" onClick={resetAndClose} disabled={saving} aria-label={isEditing ? t('關閉編輯紀錄') : t('關閉新增紀錄')}><Icon name="close" /></button>
        </header>

        {!activeType ? (
          <div className="quick-grid">
            {options.map((option) => (
              <button key={option.type} onClick={() => selectType(option.type)} data-testid={`add-${option.type}`}>
                <span className={`record-icon tone-${option.tone}`}><Icon name={option.icon} /></span>
                <strong>{t(option.label)}</strong>
                <Icon name="chevron" size={17} />
              </button>
            ))}
          </div>
        ) : (
          <form noValidate className="record-form" onSubmit={submit}>
            <div className={hasInterval ? 'record-date-time record-interval' : 'record-date-time'}>
              <label className="field">
                <span>{hasInterval ? t('結束日期') : t('日期')}</span>
                <input type="date" value={date} onChange={(event) => {
                  setDate(event.target.value);
                  if (hasInterval) setRecordStart(({ time: startTime }) => ({ time: startTime }));
                }} required />
              </label>
              {hasInterval ? (
                <RememberedField
                  field={isFeed ? 'feedDurationMinutes' : 'sleepMinutes'}
                  label={isFeed ? t('餵奶時間') : t('睡眠時間')}
                  layout={isFeed ? 'numbers' : undefined}
                  options={validEnd ? (isFeed ? quickOptions.feedDurationMinutes : quickOptions.sleepMinutes) : undefined}
                  selectedValue={validDuration ? intervalMinutes : undefined}
                  formatOption={(option) => {
                    if (typeof option.value !== 'number') return String(option.value);
                    return isFeed ? t('{0} 分鐘', option.value) : formatSleepDuration(option.value, t);
                  }}
                  onSelect={(option) => {
                    if (intervalEnd === undefined || typeof option.value !== 'number') return;
                    setRecordStart({ time: timeInputValue(intervalStartAt(intervalEnd, option.value)), durationMinutes: option.value });
                  }}
                  onDelete={onDeleteQuickOption}
                >
                  <div className="record-inline-pair">
                    <StepInput type="time" label={t('開始時間')} value={recordStart.time} onChange={(startTime) => setRecordStart({ time: startTime })} required={feedDraftStartedAt !== undefined} />
                    <StepInput type="time" label={t('結束時間')} value={time} onChange={(endTime) => {
                      setTime(endTime);
                      setRecordStart(({ time: startTime }) => ({ time: startTime }));
                    }} required />
                  </div>
                  <output className="record-result" aria-live="polite">
                    <span>{isFeed ? t('餵奶時間') : t('睡眠時間')}</span>
                    <strong>{validDuration ? (isFeed ? t('{0} 分鐘', intervalMinutes) : formatSleepDuration(intervalMinutes, t)) : '—'}</strong>
                    {overnight && <small>{t('開始時間係前一日')}</small>}
                  </output>
                </RememberedField>
              ) : (
                <StepInput type="time" label={t('時間')} value={time} onChange={setTime} required />
              )}
            </div>

            {activeType === 'feed' && (
              <>
                <div className="segmented" role="group" aria-label={t('餵奶方式')}>
                  {([['', t('未填')], ['breast', t('母乳')], ['formula', t('配方奶')], ['expressed', t('泵奶')]] as const).map(([value, label]) => (
                    <button type="button" key={value || 'blank'} className={method === value ? 'selected' : ''} aria-pressed={method === value} onClick={() => setMethod(value)}>{label}</button>
                  ))}
                </div>
                {method === 'breast' && (
                  <div className="segmented" role="group" aria-label={t('邊一邊')}>
                    {([['', t('未填')], ['left', t('左邊')], ['right', t('右邊')], ['both', t('兩邊')]] as const).map(([value, label]) => (
                      <button type="button" key={value || 'blank'} className={side === value ? 'selected' : ''} aria-pressed={side === value} onClick={() => setSide(value)}>{label}</button>
                    ))}
                  </div>
                )}
                {showAmount && (
                  <RememberedField
                    field="feedAmountMl"
                    label={t('斟奶量')}
                    suffix="mL"
                    layout="numbers"
                    options={quickOptions.feedAmountMl}
                    selectedValue={poured}
                    onSelect={(option) => setPouredMl(String(option.value))}
                    onDelete={onDeleteQuickOption}
                  >
                    <div className="record-milk-fields">
                      <StepInput type="number" label={t('斟奶量（mL）')} min={1} max={1000} allowTenths value={pouredMl} onChange={setPouredMl} placeholder={t('例如 90')} />
                      <StepInput type="number" label={t('追加奶量（mL）')} min={0} max={1000} allowTenths value={topUpMl} onChange={setTopUpMl} placeholder="0" />
                      <StepInput type="number" label={t('飲剩（mL）')} min={0} max={2000} allowTenths value={leftoverMl} onChange={setLeftoverMl} placeholder="0" />
                    </div>
                    <output className="record-result" aria-live="polite">
                      <span>{t('實際飲量')}</span>
                      <strong>{drunk === undefined ? '—' : `${drunk} mL`}</strong>
                    </output>
                  </RememberedField>
                )}
              </>
            )}

            {activeType === 'nappy' && (
              <>
                <div className="segmented" role="group" aria-label={t('尿片種類')}>
                  {([['', t('未填')], ['wet', t('濕片')], ['dirty', t('便便')], ['both', t('兩樣')]] as const).map(([value, label]) => (
                    <button type="button" key={value || 'blank'} className={nappyType === value ? 'selected' : ''} aria-pressed={nappyType === value} onClick={() => setNappyType(value)}>{label}</button>
                  ))}
                </div>
                {(nappyType === 'dirty' || nappyType === 'both') && (
                  <RememberedField
                    field="nappyStoolColour"
                    label={t('便便顏色')}
                    options={quickOptions.nappyStoolColour}
                    selectedValue={stoolColour}
                    onSelect={(option) => setStoolColour(String(option.value))}
                    onDelete={onDeleteQuickOption}
                  >
                    <label className="field record-text-field"><span>{t('便便顏色')}</span><input value={stoolColour} onChange={(event) => setStoolColour(event.target.value)} placeholder={t('例如 黃色、綠色')} /></label>
                  </RememberedField>
                )}
              </>
            )}

            {activeType === 'temperature' && (
              <div className="record-measurements record-pair">
                <RememberedField
                  field="temperatureCelsius"
                  label={t('體溫')}
                  suffix="°C"
                  options={quickOptions.temperatureCelsius}
                  selectedValue={temperature ? Number(temperature) : undefined}
                  onSelect={(option) => setTemperature(String(option.value))}
                  onDelete={onDeleteQuickOption}
                >
                  <label className="field record-compact-field"><span>{t('體溫（°C）')}</span><input type="number" inputMode="decimal" min="30" max="45" step="0.1" value={temperature} onChange={(event) => setTemperature(event.target.value)} placeholder="36.8" /></label>
                </RememberedField>
                <label className="field record-compact-field"><span>{t('量度位置')}</span><select value={measurementSite} onChange={(event) => setMeasurementSite(event.target.value)}><option value="">{t('未填')}</option><option value="腋下">{t('腋下')}</option><option value="耳探">{t('耳探')}</option><option value="其他">{t('其他')}</option></select></label>
              </div>
            )}

            {activeType === 'medicine' && (
              <>
                <RememberedField
                  field="medicinePreset"
                  label={t('藥物組合')}
                  options={quickOptions.medicinePreset}
                  selectedValue={selectedMedicinePreset}
                  formatOption={(option) => medicineOptionLabel(option, language)}
                  onSelect={(option) => {
                    if (!isMedicineQuickValue(option.value)) return;
                    setMedicineName(option.value.medicineName);
                    setMedicineAmount(String(option.value.doseMl));
                    const parsed = parseMedicineConcentration(option.value.concentration);
                    if (parsed) {
                      setMedicineConcentrationAmount(String(parsed.medicineConcentrationAmount));
                      setMedicineConcentrationUnit(parsed.medicineConcentrationUnit);
                      setMedicineConcentrationPerAmount(String(parsed.medicineConcentrationPerAmount));
                      setMedicineConcentrationPerUnit(parsed.medicineConcentrationPerUnit);
                      setMedicineAmountUnit(parsed.medicineConcentrationPerUnit);
                      setLegacyMedicineNotice('');
                    } else {
                      setMedicineConcentrationAmount('');
                      setMedicineConcentrationUnit('mg');
                      setMedicineConcentrationPerAmount('');
                      setMedicineConcentrationPerUnit('mL');
                      setMedicineAmountUnit('mL');
                      setLegacyMedicineNotice(option.value.concentration
                        ? new LocalizedError('舊濃度「{0}」未能自動拆分，請照藥物標籤重新填寫。', [option.value.concentration])
                        : '呢個舊常用組合未有濃度，請照藥物標籤補充。');
                    }
                  }}
                  onDelete={onDeleteQuickOption}
                >
                  <div className="medicine-fields">
                    <label className="field record-text-field"><span>{t('藥物名稱')}</span><input value={medicineName} onChange={(event) => setMedicineName(event.target.value)} placeholder={t('依藥物標籤填寫')} /></label>
                    <fieldset className="medicine-field-group">
                      <legend>{t('濃度')}</legend>
                      <p>{t('照藥物標籤填寫，例如：120 mg / 5 mL')}</p>
                      <div className="record-measurements record-pair">
                        <div className="medicine-quantity">
                          <label className="field"><span>{t('含量')}</span><input type="number" inputMode="decimal" min="0.0001" max="1000000" step="any" value={medicineConcentrationAmount} onChange={(event) => { setMedicineConcentrationAmount(event.target.value); setLegacyMedicineNotice(''); }} placeholder="120" /></label>
                          <div className="field medicine-unit"><select aria-label={t('含量單位')} value={medicineConcentrationUnit} onChange={(event) => setMedicineConcentrationUnit(event.target.value as MedicineActiveUnit)}><option value="mg">mg</option><option value="µg">µg</option><option value="IU">IU</option></select></div>
                        </div>
                        <div className="medicine-quantity">
                          <label className="field"><span>{t('基準份量')}</span><input type="number" inputMode={medicineConcentrationPerUnit === '滴' ? 'numeric' : 'decimal'} min={medicineConcentrationPerUnit === '滴' ? '1' : '0.0001'} max="1000" step={medicineConcentrationPerUnit === '滴' ? '1' : 'any'} value={medicineConcentrationPerAmount} onChange={(event) => { setMedicineConcentrationPerAmount(event.target.value); setLegacyMedicineNotice(''); }} placeholder="5" /></label>
                          <div className="field medicine-unit"><select aria-label={t('份量單位')} value={medicineConcentrationPerUnit} onChange={(event) => { const unit = event.target.value as MedicineAdministrationUnit; setMedicineConcentrationPerUnit(unit); setMedicineAmountUnit(unit); }}><option value="mL">mL</option><option value="滴">{t('滴')}</option></select></div>
                        </div>
                      </div>
                    </fieldset>

                    <div className="record-measurements record-pair">
                      <div className="medicine-quantity">
                        <label className="field"><span>{t('服用份量')}</span><input type="number" inputMode={medicineAmountUnit === '滴' ? 'numeric' : 'decimal'} min={medicineAmountUnit === '滴' ? '1' : '0.0001'} max="100" step={medicineAmountUnit === '滴' ? '1' : 'any'} value={medicineAmount} onChange={(event) => setMedicineAmount(event.target.value)} placeholder={medicineAmountUnit === '滴' ? t('例如 1') : t('例如 2.5')} /></label>
                        <div className="field medicine-unit"><select aria-label={t('服用單位')} value={medicineAmountUnit} onChange={(event) => setMedicineAmountUnit(event.target.value as MedicineAdministrationUnit)}><option value="mL">mL</option><option value="滴">{t('滴')}</option></select></div>
                      </div>
                      <output className="medicine-calculation" aria-live="polite">
                        <span>{t('實際劑量')}</span>
                        <strong>{actualMedicineAmount ? `${formatMedicineNumber(actualMedicineAmount.amount)} ${actualMedicineAmount.unit}` : '—'}</strong>
                        {medicineConcentrationPerUnit !== medicineAmountUnit && <small>{t('濃度同服用份量嘅單位要一致先可以換算。')}</small>}
                      </output>
                    </div>

                    {legacyMedicineNotice && <p className="medicine-legacy-notice" role="status">{translateError(t, legacyMedicineNotice)}</p>}
                  </div>
                </RememberedField>
                <div className="inline-warning"><Icon name="alert" size={18} /> {t('自動結果只係根據你輸入嘅濃度同服用份量換算，唔係服藥建議。只依照醫護或藥物標籤指示用藥。')}</div>
              </>
            )}

            {activeType === 'weight' && (
              <div className="record-measurements record-pair">
                <RememberedField
                  field="weightKg"
                  label={t('體重')}
                  suffix="kg"
                  options={quickOptions.weightKg}
                  selectedValue={weightKg ? Number(weightKg) : undefined}
                  onSelect={(option) => setWeightKg(String(option.value))}
                  onDelete={onDeleteQuickOption}
                >
                  <label className="field record-compact-field"><span>{t('體重（kg）')}</span><input type="number" inputMode="decimal" min="0.3" max="30" step="0.001" value={weightKg} onChange={(event) => setWeightKg(event.target.value)} placeholder={t('例如 3.65')} /></label>
                </RememberedField>
              </div>
            )}

            <RememberedField
              field={noteFieldByType[activeType]}
              label={activeType === 'note' ? t('內容') : t('備註')}
              layout="wrap"
              options={quickOptions[noteFieldByType[activeType]]}
              selectedValue={selectedNotes}
              onSelect={(option) => setNote(current => toggleNoteOption(current, String(option.value)))}
              onDelete={onDeleteQuickOption}
            >
              <label className="field record-note">
                <span>{activeType === 'note' ? t('內容') : t('備註')}</span>
                <textarea value={note} onChange={(event) => setNote(event.target.value)}
                  rows={Math.min(4, selectedNotes.length || 1)} placeholder={t('記低其他觀察…')} />
              </label>
            </RememberedField>

            {editingRecord && readDraft(editingRecord) && <p className="inline-warning">{t('已儲存草稿。核對資料後再儲存，就會更新紀錄。')}</p>}
            {error && <div className="form-error" role="alert">{t(error)}</div>}
            <button className="primary-button save-record" disabled={saving}>{saving ? t('儲存中…') : isEditing ? t('儲存修改') : t('儲存紀錄')}</button>
          </form>
        )}
      </section>
    </div>
  );
}
