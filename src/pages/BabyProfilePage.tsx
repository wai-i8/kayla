import { useLanguage } from '../i18n/LanguageProvider';
import { BabyProfileFields } from '../components/BabyProfileFields';
import type { BabyProfile } from '../types';

export function BabyProfilePage({ profile, onBack }: { profile: BabyProfile | null; onBack: () => void }) {
  const { t } = useLanguage();
  return (
    <div className="page baby-profile-page">
      <header className="page-header">
        <h1>{t('BB 資料')}</h1>
        <button type="button" className="secondary-button" onClick={onBack}>{t('返回今日')}</button>
      </header>
      {profile ? (
        <section className="settings-card profile-fields" aria-label={t('已儲存嘅 BB 資料')}>
          <BabyProfileFields profile={profile} />
        </section>
      ) : (
        <p className="settings-card">{t('未有 BB 資料。')}</p>
      )}
    </div>
  );
}
