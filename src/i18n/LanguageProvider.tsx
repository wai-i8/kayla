import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { DEFAULT_LANGUAGE, LANGUAGE_STORAGE_KEY, translator, type Language, type Translate } from './locale';

interface LanguageContextValue {
  language: Language;
  setLanguage: (language: Language) => void;
  t: Translate;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: DEFAULT_LANGUAGE,
  setLanguage: () => undefined,
  t: translator(DEFAULT_LANGUAGE),
});

function getLanguage(): Language {
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'en-GB' ? 'en-GB' : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(getLanguage);
  const value = useMemo(() => ({ language, setLanguage, t: translator(language) }), [language]);

  useLayoutEffect(() => {
    const isEnglish = language === 'en-GB';
    document.documentElement.lang = language;
    document.title = isEnglish ? 'KAYLA | Baby care' : 'KAYLA | BB 照顧';
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = isEnglish
      ? 'Private family space for baby care and daily records'
      : 'KAYLA 私人家庭 BB 照顧與記錄';
    const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (manifest) manifest.href = `${import.meta.env.BASE_URL}${isEnglish ? 'site.en.webmanifest' : 'site.webmanifest'}`;
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // The chosen language still applies for the current page.
    }
  }, [language]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
