import { useLanguage } from '../i18n/LanguageProvider';
import { LocalizedError, translator, translateError, type Language } from '../i18n/locale';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { dateInputValue, inputsToTimestamp, timeInputValue } from '../lib/date';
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
import { isMedicineQuickValue } from '../lib/quickOptions';
import { calculateSleepMinutes, estimatedSleepEndAt, formatSleepDuration, sleepStartAt } from '../lib/sleep';
import { Icon, type IconName } from './Icon';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { RememberedField } from './RememberedField';
import { StepInput } from './StepInput';

interface QuickAddSheetProps {
  open: boolean;
  onClose: () => void;
  onSave: (record: NewRecordInput) => Promise<void>;
  editingRecord?: BabyRecord | null;
  onUpdate: (recordId: string, record: NewRecordInput) => Promise<void>;
  records: BabyRecord[];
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
  onClose,
  onSave,
  editingRecord = null,
  onUpdate,
  records,
  quickOptions,
  onDeleteQuickOption,
}: QuickAddSheetProps) {
  const { language, t } = useLanguage();
  const [type, setType] = useState<RecordType | null>(null);
  const [date, setDate] = useState(dateInputValue());
  const [time, setTime] = useState(timeInputValue());
  const [method, setMethod] = useState<'breast' | 'formula' | 'expressed' | ''>('');
  const [side, setSide] = useState<'left' | 'right' | 'both' | ''>('');
  const [amountMl, setAmountMl] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [nappyType, setNappyType] = useState<'wet' | 'dirty' | 'both' | ''>('');
  const [stoolColour, setStoolColour] = useState('');
  const [temperature, setTemperature] = useState('');
  const [measurementSite, setMeasurementSite] = useState('');
  const [sleepStart, setSleepStart] = useState<{ time: string; durationMinutes?: number }>({ time: '' });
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
  const showAmount = activeType === 'feed' && (method === 'formula' || method === 'expressed');

  const resetDetails = () => {
    setMethod('');
    setSide('');
    setAmountMl('');
    setDurationMinutes('');
    setNappyType('');
    setStoolColour('');
    setTemperature('');
    setMeasurementSite('');
    setSleepStart({ time: '' });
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
    setType(nextType);
    setError('');
    if (nextType !== 'feed') return;

    const recentFeeds = records.filter((record) => record.type === 'feed').sort((a, b) => (
      (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt) || b.occurredAt - a.occurredAt
    ));
    const lastDuration = recentFeeds.find((record) => typeof record.details.durationMinutes === 'number');
    const lastAmount = recentFeeds.find((record) => typeof record.details.amountMl === 'number');
    setMethod('formula');
    setDurationMinutes(numberInputValue(lastDuration?.details.durationMinutes));
    setAmountMl(numberInputValue(lastAmount?.details.amountMl));
  };

  useEffect(() => {
    if (!open) return;
    resetForm();
    if (editingRecord) {
      const details = editingRecord.details;
      const recordedTime = estimatedSleepEndAt(editingRecord) ?? editingRecord.occurredAt;
      setType(editingRecord.type);
      setDate(dateInputValue(recordedTime));
      setTime(timeInputValue(recordedTime));
      setMethod(details.method || '');
      setSide(details.side || '');
      setAmountMl(numberInputValue(details.amountMl));
      setDurationMinutes(numberInputValue(details.durationMinutes));
      setNappyType(details.nappyType || '');
      setStoolColour(details.stoolColour || '');
      setTemperature(numberInputValue(details.valueCelsius));
      setMeasurementSite(details.measurementSite || '');
      if (editingRecord.type === 'sleep' && typeof details.sleepMinutes === 'number' && details.sleepMinutes >= 1 && details.sleepMinutes <= 1440) {
        setSleepStart({
          time: timeInputValue(sleepStartAt(recordedTime, details.sleepMinutes)),
          durationMinutes: details.sleepMinutes,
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
  }, [open, editingRecord?.id]);

  if (!open) return null;

  const previousSleepEnd = editingRecord?.type === 'sleep'
    ? (estimatedSleepEndAt(editingRecord) ?? editingRecord.occurredAt)
    : undefined;
  const sleepEndUnchanged = previousSleepEnd !== undefined
    && date === dateInputValue(previousSleepEnd)
    && time === timeInputValue(previousSleepEnd);
  const sleepEnd = activeType === 'sleep' && /^\d{4}-\d{2}-\d{2}$/.test(date) && time
    ? (sleepEndUnchanged ? previousSleepEnd : inputsToTimestamp(date, time))
    : undefined;
  const validSleepEnd = sleepEnd !== undefined && Number.isFinite(sleepEnd) && dateInputValue(sleepEnd) === date && timeInputValue(sleepEnd) === time;
  const sleepMinutes = validSleepEnd && sleepStart.time
    ? (sleepStart.durationMinutes ?? calculateSleepMinutes(sleepEnd, sleepStart.time))
    : undefined;
  const validSleepDuration = sleepMinutes !== undefined && sleepMinutes >= 1 && sleepMinutes <= 1440;
  const sleepOvernight = validSleepDuration && sleepEnd !== undefined && dateInputValue(sleepStartAt(sleepEnd, sleepMinutes)) !== date;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const recordType = editingRecord?.type || type;
    if (!recordType) return;

    if (recordType === 'sleep' && !validSleepEnd) {
      setError('睡眠結束時間無效，請重新選擇。');
      return;
    }
    const now = Date.now();
    const recordTime = sleepEnd ?? inputsToTimestamp(date, time);
    if (!Number.isFinite(recordTime) || (recordType !== 'sleep' && recordTime > now + 10 * 60_000)) {
      setError('紀錄時間唔可以係未來時間。');
      return;
    }

    const details: NewRecordInput['details'] = {};
    const estimatedSleep = recordType === 'sleep' && recordTime > now;
    let occurredAt = recordTime;
    if (note.trim()) details.note = note.trim();

    if (recordType === 'feed') {
      if (method) details.method = method;
      if (method === 'breast' && side) details.side = side;

      const durationText = durationMinutes.trim();
      if (durationText) {
        const duration = Number(durationText);
        if (!Number.isFinite(duration) || duration <= 0 || duration > 300) {
          setError('餵奶時間請輸入 1–300 分鐘。');
          return;
        }
        details.durationMinutes = duration;
      }

      if (method === 'formula' || method === 'expressed') {
        const amountText = amountMl.trim();
        if (amountText) {
          const amount = Number(amountText);
          if (!Number.isFinite(amount) || amount <= 0 || amount > 1000) {
            setError('奶量請輸入 1–1000 mL。');
            return;
          }
          details.amountMl = amount;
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
        if (!Number.isFinite(value) || value < 30 || value > 45) {
          setError('體溫請輸入 30–45°C。');
          return;
        }
        details.valueCelsius = value;
      }
      if (measurementSite) details.measurementSite = measurementSite;
    }
    if (recordType === 'sleep' && sleepStart.time) {
      if (!validSleepDuration) {
        setError('請輸入有效嘅開始同結束時間，睡眠時間須介乎 1 分鐘至 24 小時。');
        return;
      }
      details.sleepMinutes = sleepMinutes;
    }
    if (estimatedSleep) {
      if (!validSleepDuration) {
        setError('結束時間未到，請先填寫開始時間。');
        return;
      }
      occurredAt = sleepStartAt(recordTime, sleepMinutes);
      if (occurredAt > now) {
        setError('睡眠開始時間唔可以係未來時間。');
        return;
      }
    }
    if (recordType === 'medicine') {
      const hasAnyMedicineDetails = Boolean(
        medicineName.trim()
        || medicineConcentrationAmount.trim()
        || medicineConcentrationPerAmount.trim()
        || medicineAmount.trim(),
      );
      if (hasAnyMedicineDetails) {
        if (!medicineName.trim()) {
          setError('填寫藥物資料後，請同時輸入藥物名稱。');
          return;
        }
        const concentrationAmount = Number(medicineConcentrationAmount);
        const concentrationPerAmount = Number(medicineConcentrationPerAmount);
        const administeredAmount = Number(medicineAmount);
        if (!administeredAmount || administeredAmount <= 0 || administeredAmount > 100) {
          setError('請輸入有效嘅服用份量。');
          return;
        }
        if (!concentrationAmount || concentrationAmount <= 0 || concentrationAmount > 1_000_000) {
          setError('請依藥物標籤輸入有效濃度含量。');
          return;
        }
        if (!concentrationPerAmount || concentrationPerAmount <= 0 || concentrationPerAmount > 1_000) {
          setError('請輸入濃度嘅「基準份量」。');
          return;
        }
        if (medicineConcentrationPerUnit === '滴' && !Number.isInteger(concentrationPerAmount)) {
          setError('濃度以滴為單位時，請輸入完整滴數。');
          return;
        }
        if (medicineAmountUnit === '滴' && !Number.isInteger(administeredAmount)) {
          setError('服用份量以滴為單位時，請輸入完整滴數。');
          return;
        }
        if (medicineConcentrationPerUnit !== medicineAmountUnit) {
          setError('濃度嘅份量單位同服用份量單位要一致。');
          return;
        }
        details.medicineName = medicineName.trim();
        details.concentration = canonicalMedicineConcentration({
          medicineConcentrationAmount: concentrationAmount,
          medicineConcentrationUnit,
          medicineConcentrationPerAmount: concentrationPerAmount,
          medicineConcentrationPerUnit,
          medicineAmount: administeredAmount,
          medicineAmountUnit,
        });
        // Keep the established key so current live Database Rules and old clients remain compatible.
        details.doseMl = administeredAmount;
      }
    }
    if (recordType === 'weight') {
      const weightText = weightKg.trim();
      if (weightText) {
        const weight = Number(weightText);
        if (!Number.isFinite(weight) || weight < 0.3 || weight > 30) {
          setError('體重請輸入 0.3–30 kg。');
          return;
        }
        details.weightKg = weight;
      }
    }

    setSaving(true);
    setError('');
    try {
      const input: NewRecordInput = { type: recordType, occurredAt, details };
      if (estimatedSleep) input.status = 'draft';
      if (editingRecord) {
        await onUpdate(editingRecord.id, input);
      } else {
        await onSave(input);
      }
      resetAndClose();
    } catch {
      setError(editingRecord ? '未能更新紀錄，請檢查網絡後再試。' : '未能儲存紀錄，請檢查網絡後再試。');
      setSaving(false);
    }
  };

  const selected = options.find((option) => option.type === activeType);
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
          <form className="record-form" onSubmit={submit}>
            <div className={activeType === 'sleep' ? 'record-date-time sleep-date-time' : 'record-date-time'}>
              <label className="field">
                <span>{activeType === 'sleep' ? t('結束日期') : t('日期')}</span>
                <input type="date" min="2020-01-01" max={activeType === 'sleep' ? undefined : dateInputValue()} value={date} onChange={(event) => {
                  setDate(event.target.value);
                  if (activeType === 'sleep') setSleepStart(({ time: startTime }) => ({ time: startTime }));
                }} required />
              </label>
              {activeType === 'sleep' ? (
                <RememberedField
                  field="sleepMinutes"
                  label={t('睡眠時間')}
                  options={validSleepEnd ? quickOptions.sleepMinutes : undefined}
                  selectedValue={validSleepDuration ? sleepMinutes : undefined}
                  formatOption={(option) => typeof option.value === 'number' ? formatSleepDuration(option.value, t) : String(option.value)}
                  onSelect={(option) => {
                    if (sleepEnd === undefined || typeof option.value !== 'number') return;
                    setSleepStart({ time: timeInputValue(sleepStartAt(sleepEnd, option.value)), durationMinutes: option.value });
                  }}
                  onDelete={onDeleteQuickOption}
                >
                  <div className="sleep-times">
                    <StepInput type="time" label={t('開始時間')} value={sleepStart.time} onChange={(startTime) => setSleepStart({ time: startTime })} />
                    <StepInput type="time" label={t('結束時間')} value={time} onChange={(endTime) => {
                      setTime(endTime);
                      setSleepStart(({ time: startTime }) => ({ time: startTime }));
                    }} required />
                  </div>
                  <output className="sleep-duration" aria-live="polite">
                    <span>{t('睡眠時間')}</span>
                    <strong>{validSleepDuration ? formatSleepDuration(sleepMinutes, t) : '—'}</strong>
                    {sleepOvernight && <small>{t('開始時間係前一日')}</small>}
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
                <div className="record-measurements record-pair">
                  <RememberedField
                    field="feedDurationMinutes"
                    label={t('餵奶時間')}
                    suffix={t('分鐘')}
                    layout="numbers"
                    options={quickOptions.feedDurationMinutes}
                    selectedValue={durationMinutes ? Number(durationMinutes) : undefined}
                    onSelect={(option) => setDurationMinutes(String(option.value))}
                    onDelete={onDeleteQuickOption}
                  >
                    <StepInput type="number" label={t('餵奶（分鐘）')} min={1} max={300} value={durationMinutes} onChange={setDurationMinutes} placeholder={t('例如 20')} />
                  </RememberedField>
                  {showAmount && (
                    <RememberedField
                      field="feedAmountMl"
                      label={t('奶量')}
                      suffix="mL"
                      layout="numbers"
                      options={quickOptions.feedAmountMl}
                      selectedValue={amountMl ? Number(amountMl) : undefined}
                      onSelect={(option) => setAmountMl(String(option.value))}
                      onDelete={onDeleteQuickOption}
                    >
                      <StepInput type="number" label={t('奶量（mL）')} min={1} max={1000} allowTenths value={amountMl} onChange={setAmountMl} placeholder={t('例如 90')} />
                    </RememberedField>
                  )}
                </div>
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
                    <label className="field record-text-field"><span>{t('便便顏色')}</span><input value={stoolColour} onChange={(event) => setStoolColour(event.target.value)} maxLength={80} placeholder={t('例如 黃色、綠色')} /></label>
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
                    <label className="field record-text-field"><span>{t('藥物名稱')}</span><input value={medicineName} onChange={(event) => setMedicineName(event.target.value)} maxLength={120} placeholder={t('依藥物標籤填寫')} /></label>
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
              selectedValue={note}
              onSelect={(option) => setNote(String(option.value))}
              onDelete={onDeleteQuickOption}
            >
              <label className="field record-note"><span>{activeType === 'note' ? t('內容') : t('備註')}</span><textarea value={note} onChange={(event) => setNote(event.target.value)} rows={1} maxLength={1000} placeholder={t('記低其他觀察…')} /></label>
            </RememberedField>

            {error && <div className="form-error" role="alert">{t(error)}</div>}
            <button className="primary-button save-record" disabled={saving}>{saving ? t('儲存中…') : isEditing ? t('儲存修改') : t('儲存紀錄')}</button>
          </form>
        )}
      </section>
    </div>
  );
}
