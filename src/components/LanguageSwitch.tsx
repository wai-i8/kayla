import { useLanguage } from '../i18n/LanguageProvider';

export function LanguageSwitch() {
  const { language, setLanguage } = useLanguage();
  const isEnglish = language === 'en-GB';
  const nextLanguage = isEnglish ? 'zh-HK' : 'en-GB';
  const label = isEnglish ? 'Switch to Traditional Chinese' : '切換至英文';

  return (
    <button type="button" className="language-switch" onClick={() => setLanguage(nextLanguage)} aria-label={label} title={label}>
      <span lang={nextLanguage}>{isEnglish ? '繁' : 'EN'}</span>
    </button>
  );
}
