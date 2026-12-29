import { useLanguage } from '../i18n/LanguageProvider';
import { useDrafts } from '../hooks/useDeviceDrafts';
import { DeviceDraftList } from '../components/DeviceDraftList';
import { useEffect, useState, type FormEvent } from 'react';
import type { AuthUser, BabyProfile } from '../types';
import { BabyProfileFields } from '../components/BabyProfileFields';
import { Icon } from '../components/Icon';
import { dateInputValue } from '../lib/date';
import type { Theme } from '../lib/theme';
import type { useScreenWakeLock } from '../hooks/useScreenWakeLock';

interface SettingsPageProps {
  user: AuthUser;
  profile: BabyProfile | null;
  isDemo: boolean;
  canEditProfile: boolean;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  screenWakeLock: ReturnType<typeof useScreenWakeLock>;
  onSaveProfile: (profile: BabyProfile) => Promise<void>;
  onLogout: () => Promise<void>;
}

const emptyProfile: BabyProfile = {
  name: '',
  dateOfBirth: '',
  timeOfBirth: '',
  gestationalWeeks: 40,
  feedingMethod: '',
  gpName: '',
  notes: '',
};

export function SettingsPage({ user, profile, isDemo, canEditProfile, theme, onThemeChange, screenWakeLock, onSaveProfile, onLogout }: SettingsPageProps) {
  const { t } = useLanguage();
  const drafts = useDrafts();
  const draft = drafts.items.find(item => item.kind === 'profile');
  const savedForm = (canEditProfile && draft?.value) || profile || emptyProfile;
  const [form, setForm] = useState<BabyProfile>(savedForm);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => setForm(savedForm), [savedForm]);

  const update = <K extends keyof BabyProfile>(key: K, value: BabyProfile[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setMessage('');
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEditProfile) return;
    setSaving(true);
    setMessage('');
    try {
      if (!event.currentTarget.checkValidity() || !form.name.trim() || !form.dateOfBirth
        || form.dateOfBirth.length !== 10 || form.dateOfBirth < '1900-01-01' || form.dateOfBirth > dateInputValue()
        || form.name.length > 80 || (form.allergies?.length ?? 0) > 500 || (form.notes?.length ?? 0) > 2000
        || [form.birthPlace, form.gpName, form.healthVisitor].some(text => text && text.length > 200)) {
        await drafts.put({ id: 'profile', kind: 'profile', value: form });
        return;
      }
      try {
        await onSaveProfile({ ...form, name: form.name.trim() });
      } catch {
        await drafts.put({ id: 'profile', kind: 'profile', value: form });
        return;
      }
      if (draft) await drafts.discard(draft.id);
      setMessage('BB 資料已經儲存。');
    } catch {
      setMessage('未能儲存本機草稿，請檢查瀏覽器儲存空間。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page settings-page">
      <header className="page-header"><div><p className="eyebrow">FAMILY SPACE</p><h1>{t('設定')}</h1><p>{t('管理網站外觀、BB 基本資料同登入帳戶。')}</p></div></header>

      <div className="settings-layout">
        <section className="settings-card theme-card" aria-labelledby="theme-heading">
          <div className="settings-card-heading">
            <span className="settings-icon"><Icon name="moon" /></span>
            <div><h2 id="theme-heading">{t('外觀')}</h2><p>{t('主題選擇會儲存喺呢個瀏覽器。')}</p></div>
          </div>
          <fieldset className="theme-options">
            <legend className="sr-only">{t('網站主題')}</legend>
            <label>
              <input type="radio" name="theme" value="dark" checked={theme === 'dark'} onChange={() => onThemeChange('dark')} />{t('深色')}</label>
            <label>
              <input type="radio" name="theme" value="light" checked={theme === 'light'} onChange={() => onThemeChange('light')} />{t('淺色')}</label>
          </fieldset>
        </section>

        <section className="settings-card theme-card wake-lock-card" aria-labelledby="wake-lock-heading">
          <div className="settings-card-heading">
            <span className="settings-icon"><Icon name="screen" /></span>
            <div>
              <h2 id="wake-lock-heading">{t('螢幕常亮')}</h2>
              <p>{t('只喺 KAYLA 網站顯示時保持螢幕亮着，設定只儲存喺呢個瀏覽器。')}</p>
              <p className="wake-lock-status" role="status" data-active={screenWakeLock.active}>
                {!screenWakeLock.supported ? t('呢個瀏覽器唔支援螢幕常亮。') : screenWakeLock.active ? t('螢幕常亮已生效') : screenWakeLock.enabled ? t('暫未生效，可能受系統或省電設定限制。') : t('已關閉')}
              </p>
            </div>
          </div>
          <label className="wake-lock-toggle">
            <input type="checkbox" role="switch" checked={screenWakeLock.enabled} disabled={!screenWakeLock.supported} onChange={(event) => screenWakeLock.changeEnabled(event.target.checked)} aria-label={t('保持螢幕常亮')} />
            <span>{screenWakeLock.enabled ? t('已開啟') : t('已關閉')}</span>
          </label>
        </section>

        <form noValidate className="settings-card profile-form" onSubmit={submit}>
          <div className="settings-card-heading"><span className="settings-icon"><Icon name="user" /></span><div><h2>{t('BB 基本資料')}</h2><p>{t('出生日期會用嚟計算日齡同疫苗參考日期。資料未齊都可以先儲存草稿。')}</p></div></div>
          {!canEditProfile && <div className="read-only-notice"><Icon name="shield" size={18} />{t('屋企人帳戶可以查看資料，但 BB 基本資料只可以由主要帳戶修改。')}</div>}
          <fieldset className="profile-fields" disabled={!canEditProfile}>
            {canEditProfile && draft && <DeviceDraftList items={[{
              id: draft.id, label: t('BB 基本資料'), open: () => document.querySelector<HTMLInputElement>('.profile-fields input')?.focus(),
            }]} />}
            <BabyProfileFields profile={form} onChange={update} />
            {message && <div className={message === 'BB 資料已經儲存。' ? 'form-success' : 'form-error'} role="status">{t(message)}</div>}
            <button className="primary-button" disabled={saving}>{saving ? t('儲存中…') : t('儲存 BB 資料')}</button>
          </fieldset>
        </form>

        <div className="settings-side">
          <section className="settings-card account-card">
            <div className="settings-card-heading"><span className="settings-icon"><Icon name="shield" /></span><div><h2>{t('登入帳戶')}</h2><p>{t('每位照顧者應該使用獨立帳戶。')}</p></div></div>
            <div className="account-row"><span className="account-avatar">{(user.email || 'K').slice(0, 1).toUpperCase()}</span><div><strong>{user.email?.split('@')[0] || t('家庭成員')}</strong><small>{isDemo ? t('本機示範模式') : user.email}</small></div><span className="status-dot">{t('已登入')}</span></div>
            {isDemo && <div className="demo-notice">{t('示範模式唔會讀寫正式 Firebase，重新整理後資料會重設。')}</div>}
            <button className="secondary-button logout-button" type="button" onClick={onLogout}><Icon name="logout" size={18} />{t('登出')}</button>
          </section>

          <section className="settings-card privacy-card">
            <p className="eyebrow">PRIVACY</p><h2>{t('私人資料位置')}</h2>
            <ul><li><Icon name="check" />{t('私人紀錄只存放於 Firebase `/kayla`')}</li><li><Icon name="check" />{t('未登入前唔會讀取任何 BB 資料')}</li><li><Icon name="check" />{t('網站冇公開註冊入口')}</li></ul>
            <p className="small-print">{t('家庭登入 ID 只存放於本機設定；正式使用前需要將 `/kayla` 權限合併入 Firebase 現有 Rules。')}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
