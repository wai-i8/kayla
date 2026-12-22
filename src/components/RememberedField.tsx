import { useLanguage } from '../i18n/LanguageProvider';
import { useId, useMemo, useState, type ReactNode } from 'react';
import type { QuickOption, QuickOptionField, QuickOptionValue } from '../types';
import { formatMedicineConcentration } from '../lib/medicine';
import { noteParts } from '../lib/quickOptions';
import { Icon } from './Icon';

interface RememberedFieldProps {
  field: QuickOptionField;
  label: string;
  options?: QuickOption[];
  selectedValue?: QuickOptionValue | string[];
  suffix?: string;
  layout?: 'numbers' | 'wrap';
  children: ReactNode;
  formatOption?: (option: QuickOption) => string;
  onSelect: (option: QuickOption) => void;
  onDelete: (field: QuickOptionField, id: string) => Promise<void>;
}

function valuesMatch(current: RememberedFieldProps['selectedValue'], option: QuickOptionValue) {
  if (current === undefined) return false;
  if (Array.isArray(current)) return typeof option === 'string' && noteParts(option).every(part => current.includes(part));
  if (typeof current === 'object' || typeof option === 'object') {
    if (typeof current !== 'object' || typeof option !== 'object') return false;
    return current.medicineName.trim() === option.medicineName.trim()
      && formatMedicineConcentration(current) === formatMedicineConcentration(option)
      && current.doseMl === option.doseMl;
  }
  if (typeof current === 'number' || typeof option === 'number') {
    const currentNumber = Number(current);
    const optionNumber = Number(option);
    return Number.isFinite(currentNumber) && Number.isFinite(optionNumber) && currentNumber === optionNumber;
  }
  return current.trim() === option.trim();
}

export function RememberedField({
  field,
  label,
  options = [],
  selectedValue,
  suffix,
  layout,
  children,
  formatOption,
  onSelect,
  onDelete,
}: RememberedFieldProps) {
  const { t } = useLanguage();
  const headingId = useId();
  const [managing, setManaging] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [deleteError, setDeleteError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const multiple = Array.isArray(selectedValue);

  const sortedOptions = useMemo(
    () => [...options]
      .filter((option) => !hiddenIds.includes(option.id))
      .sort((a, b) => b.lastUsedAt - a.lastUsedAt),
    [hiddenIds, options],
  );

  const optionLabel = (option: QuickOption) => {
    if (formatOption) return formatOption(option);
    if (typeof option.value === 'object') return t('已儲存組合');
    const value = String(option.value).trim();
    return suffix ? `${value} ${suffix}` : value;
  };

  const choose = (option: QuickOption) => {
    onSelect(option);
    if (!multiple) setAnnouncement(t('已填入{0}：{1}', label, optionLabel(option)));
  };

  const deleteOption = async (option: QuickOption) => {
    setDeletingId(option.id);
    setDeleteError('');
    try {
      await onDelete(field, option.id);
      setHiddenIds((current) => [...current, option.id]);
      setAnnouncement(t('已刪除常用{0}：{1}', label, optionLabel(option)));
    } catch {
      setDeleteError('未能刪除呢個常用值，請檢查網絡後再試。');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="remembered-field">
      {children}
      {sortedOptions.length > 0 && (
        <section className="remembered-options" data-layout={layout} aria-labelledby={headingId}>
          <span className={layout ? 'sr-only' : 'remembered-options-label'} id={headingId}>{t('常用{0}', label)}</span>
          {!managing && (
            <div className="remembered-chip-list">
              {sortedOptions.slice(0, layout === 'wrap' ? 4 : 5).map((option) => {
                const text = optionLabel(option);
                const displayValue = layout === 'numbers' && typeof option.value === 'number' ? option.value : text;
                const selected = valuesMatch(selectedValue, option.value);
                return (
                  <button
                    type="button"
                    className="remembered-chip"
                    key={option.id}
                    aria-label={multiple ? text : t('填入{0}：{1}', label, text)}
                    aria-pressed={selected}
                    title={text}
                    onClick={() => choose(option)}
                  >
                    <span>{displayValue}</span>
                    {selected && layout !== 'numbers' && <Icon name="check" size={15} />}
                  </button>
                );
              })}
            </div>
          )}
          <button
            type="button"
            className="remembered-manage-toggle"
            aria-expanded={managing}
            onClick={() => {
              setManaging((current) => !current);
              setDeleteError('');
            }}
          >
            {managing ? t('完成') : t('管理')}
          </button>
          {managing && (
            <div className="remembered-manage-list">
              {sortedOptions.map((option) => {
                const text = optionLabel(option);
                return (
                  <div className="remembered-manage-row" key={option.id}>
                    <button
                      type="button"
                      className="remembered-manage-option"
                      aria-label={multiple ? text : t('填入{0}：{1}', label, text)}
                      aria-pressed={valuesMatch(selectedValue, option.value)}
                      title={text}
                      onClick={() => choose(option)}
                    >
                      {text}
                    </button>
                    <button
                      type="button"
                      className="remembered-delete"
                      disabled={deletingId !== null}
                      aria-label={t('刪除常用{0}：{1}', label, text)}
                      onClick={() => void deleteOption(option)}
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {deleteError && <p className="remembered-error" role="alert">{t(deleteError)}</p>}
        </section>
      )}
      <span className="sr-only" aria-live="polite">{announcement}</span>
    </div>
  );
}
