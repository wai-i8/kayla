import { useLanguage } from '../i18n/LanguageProvider';
import { cloneElement, useId } from 'react';
import type { AriaAttributes, ReactElement } from 'react';
import type { BabyProfile } from '../types';
import { dateInputValue } from '../lib/date';
import { StepInput } from './StepInput';

interface BabyProfileFieldsProps {
  profile: BabyProfile;
  onChange?: <Key extends keyof BabyProfile>(key: Key, value: BabyProfile[Key]) => void;
}

const deliveryMethods = [
  ['vaginal', '陰道分娩（順產）'], ['assisted-vaginal', '輔助陰道分娩（吸盤／產鉗）'], ['caesarean', '剖腹產（開刀）'],
] as const;
const birthPresentations = [
  ['head-first', '頭位（頭先）'], ['breech', '臀位'], ['transverse', '橫位'], ['other', '其他胎位'],
] as const;
const feedingMethods = [['breast', '母乳'], ['formula', '配方奶'], ['mixed', '混合餵養']] as const;
const bloodTypes = (['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const).map((type) => [type, type] as const);

function ProfileField({ label, value, children }: { label: string; value?: string | number; children?: ReactElement<AriaAttributes> }) {
  const { t } = useLanguage();
  const labelId = useId();
  if (children) return <label className="field"><span id={labelId}>{label}</span>{cloneElement(children, { 'aria-labelledby': labelId })}</label>;
  return <div className="profile-value"><span>{label}</span><strong>{value === '' || value === undefined ? t('未填寫') : value}</strong></div>;
}

function ProfileSelect<Value extends string>({ label, value, options, onChange, emptyLabel = '未填寫' }: {
  label: string;
  value?: Value | '';
  options: ReadonlyArray<readonly [Value, string]>;
  onChange?: (value: Value | undefined) => void;
  emptyLabel?: string;
}) {
  const { t } = useLanguage();
  return (
    <ProfileField label={label} value={t(options.find(([key]) => key === value)?.[1] ?? emptyLabel)}>
      {onChange && (
        <select value={value ?? ''} onChange={(event) => onChange(options.find(([key]) => key === event.target.value)?.[0])}>
          <option value="">{t(emptyLabel)}</option>
          {options.map(([key, text]) => <option key={key} value={key}>{t(text)}</option>)}
        </select>
      )}
    </ProfileField>
  );
}

export function BabyProfileFields({ profile, onChange }: BabyProfileFieldsProps) {
  const { t } = useLanguage();
  const birthHeadingId = useId();
  const careHeadingId = useId();
  const SectionHeading = onChange ? 'h3' : 'h2';

  return (
    <>
      <ProfileField label={t('BB 顯示名稱')} value={profile.name}>
        {onChange && <input value={profile.name} onChange={(event) => onChange('name', event.target.value)} placeholder={t('例如 Kayla')} maxLength={80} required />}
      </ProfileField>
      <div className="form-row two-columns">
        <ProfileField label={t('出生日期')} value={profile.dateOfBirth}>
          {onChange && <input type="date" max={dateInputValue()} value={profile.dateOfBirth} onChange={(event) => onChange('dateOfBirth', event.target.value)} required />}
        </ProfileField>
        {onChange
          ? <StepInput type="time" label={t('出生時間')} value={profile.timeOfBirth || ''} onChange={(value) => onChange('timeOfBirth', value)} />
          : <ProfileField label={t('出生時間')} value={profile.timeOfBirth} />}
      </div>
      <section className="profile-section" aria-labelledby={birthHeadingId}>
        <SectionHeading id={birthHeadingId}>{t('出生資料')}</SectionHeading>
        <div className="form-row two-columns">
          <ProfileField label={t('出生週數')} value={profile.gestationalWeeks}>
            {onChange && <input type="number" inputMode="numeric" min="20" max="45" value={profile.gestationalWeeks || ''} onChange={(event) => onChange('gestationalWeeks', Number(event.target.value) || undefined)} placeholder="40" />}
          </ProfileField>
          <ProfileField label={t('出生體重（kg）')} value={profile.birthWeightKg}>
            {onChange && <input type="number" inputMode="decimal" min="0.3" max="30" step="0.001" value={profile.birthWeightKg || ''} onChange={(event) => onChange('birthWeightKg', Number(event.target.value) || undefined)} placeholder="3.28" />}
          </ProfileField>
          <ProfileField label={t('出生身長（cm）')} value={profile.birthLengthCm}>
            {onChange && <input type="number" inputMode="decimal" min="0.1" step="0.1" value={profile.birthLengthCm ?? ''} onChange={(event) => onChange('birthLengthCm', event.target.value === '' ? undefined : event.target.valueAsNumber)} />}
          </ProfileField>
          <ProfileField label={t('出生頭圍（cm）')} value={profile.birthHeadCircumferenceCm}>
            {onChange && <input type="number" inputMode="decimal" min="0.1" step="0.1" value={profile.birthHeadCircumferenceCm ?? ''} onChange={(event) => onChange('birthHeadCircumferenceCm', event.target.value === '' ? undefined : event.target.valueAsNumber)} />}
          </ProfileField>
          <ProfileSelect<(typeof deliveryMethods)[number][0]> label={t('分娩方式')} value={profile.deliveryMethod} options={deliveryMethods} onChange={onChange && ((value) => onChange('deliveryMethod', value))} />
          <ProfileSelect<(typeof birthPresentations)[number][0]> label={t('分娩時胎位')} value={profile.birthPresentation} options={birthPresentations} onChange={onChange && ((value) => onChange('birthPresentation', value))} />
        </div>
        <ProfileField label={t('出生地點')} value={profile.birthPlace}>
          {onChange && <input value={profile.birthPlace ?? ''} onChange={(event) => onChange('birthPlace', event.target.value)} placeholder={t('例如醫院名稱')} maxLength={200} />}
        </ProfileField>
      </section>
      <section className="profile-section" aria-labelledby={careHeadingId}>
        <SectionHeading id={careHeadingId}>{t('健康同照顧')}</SectionHeading>
        <div className="form-row two-columns">
          <ProfileSelect<(typeof bloodTypes)[number][0]> label={t('BB 血型')} value={profile.bloodType} options={bloodTypes} onChange={onChange && ((value) => onChange('bloodType', value))} />
          <ProfileSelect<(typeof feedingMethods)[number][0]> label={t('主要餵養方式')} value={profile.feedingMethod} options={feedingMethods} emptyLabel={t('未設定')} onChange={onChange && ((value) => onChange('feedingMethod', value ?? ''))} />
          <ProfileField label={t('GP／診所')} value={profile.gpName}>
            {onChange && <input value={profile.gpName || ''} onChange={(event) => onChange('gpName', event.target.value)} placeholder={t('診所名稱')} maxLength={200} />}
          </ProfileField>
          <ProfileField label={t('健康訪視員（Health Visitor）')} value={profile.healthVisitor}>
            {onChange && <input value={profile.healthVisitor ?? ''} onChange={(event) => onChange('healthVisitor', event.target.value)} placeholder={t('姓名或團隊名稱')} maxLength={200} />}
          </ProfileField>
        </div>
        <ProfileField label={t('已知敏感／過敏')} value={profile.allergies}>
          {onChange && <textarea rows={2} value={profile.allergies ?? ''} onChange={(event) => onChange('allergies', event.target.value)} placeholder={t('例如食物、藥物同曾經出現嘅反應')} maxLength={500} />}
        </ProfileField>
        <ProfileField label={t('重要備註')} value={profile.notes}>
          {onChange && <textarea rows={3} value={profile.notes || ''} onChange={(event) => onChange('notes', event.target.value)} placeholder={t('例如出院時醫護提供嘅個別安排')} maxLength={2000} />}
        </ProfileField>
      </section>
    </>
  );
}
