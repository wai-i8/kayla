import english from './en.json';

export type Language = 'zh-HK' | 'en-GB';
type MessageValue = string | number | undefined;
export type Translate = (source: string, ...values: MessageValue[]) => string;
export type Translations = Readonly<Record<string, string>>;

export const DEFAULT_LANGUAGE: Language = 'zh-HK';
export const LANGUAGE_STORAGE_KEY = 'kayla-language';

function lookup(catalogue: Translations, source: string) {
  return Object.hasOwn(catalogue, source) ? catalogue[source] : source;
}

function interpolate(message: string, values: MessageValue[]) {
  if (!values.length) return message;
  return message.replace(/\{(\d+)(?:\|([^{}|]+)\|([^{}|]+))?\}/g, (_, index, singular, plural) => {
    const value = values[Number(index)];
    if (plural !== undefined) return value === 1 ? singular : plural;
    return String(value ?? '');
  });
}

export function translator(language: Language): Translate {
  return (source, ...values) => interpolate(language === 'en-GB' ? lookup(english, source) : source, values);
}

export class LocalizedError extends Error {
  constructor(readonly source: string, readonly values: string[]) {
    super(interpolate(source, values));
  }
}

export function translateError(t: Translate, error: string | LocalizedError) {
  return typeof error === 'string' ? t(error) : t(error.source, ...error.values.map((value) => t(value)));
}

// The authored content is JSON-shaped. Translate its copy while retaining IDs, URLs and timing data.
export function localizeContent<T>(value: T, catalogue: Translations): T;
export function localizeContent(value: unknown, catalogue: Translations): unknown {
  if (typeof value === 'string') return lookup(catalogue, value);
  if (Array.isArray(value)) return value.map((item) => localizeContent(item, catalogue));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, localizeContent(item, catalogue)]));
  }
  return value;
}
