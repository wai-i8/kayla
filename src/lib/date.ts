import { DEFAULT_LANGUAGE, translator, type Language } from '../i18n/locale';

const UK_TIME_ZONE = 'Europe/London';
const ukTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: UK_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const ukDateInputFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: UK_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function formatTime(timestamp: number) {
  return ukTimeFormatter.format(timestamp);
}

export function formatLongDate(timestamp: number, language: Language = DEFAULT_LANGUAGE) {
  return new Intl.DateTimeFormat(language, {
    timeZone: UK_TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  }).format(timestamp);
}

export function dateInputValue(timestamp = Date.now()) {
  const parts = ukDateInputFormatter.formatToParts(timestamp);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

export function timeInputValue(timestamp = Date.now()) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: UK_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(timestamp);
}

export function inputsToTimestamp(date: string, time: string) {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const wallClockAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);

  const offsetAt = (timestamp: number) => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: UK_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(timestamp);
    const values = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]));
    return Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute, values.second) - timestamp;
  };

  const firstPass = wallClockAsUtc - offsetAt(wallClockAsUtc);
  return wallClockAsUtc - offsetAt(firstPass);
}

export function startOfUkDay(dayOffset = 0, timestamp = Date.now()) {
  const [year, month, day] = dateInputValue(timestamp).split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1, day + dayOffset, 12));
  const targetDate = [
    target.getUTCFullYear(),
    String(target.getUTCMonth() + 1).padStart(2, '0'),
    String(target.getUTCDate()).padStart(2, '0'),
  ].join('-');
  return inputsToTimestamp(targetDate, '00:00');
}

export function startOfToday() {
  return startOfUkDay();
}

export function intervalStartAt(endedAt: number, minutes: number) {
  return endedAt - minutes * 60_000;
}

export function minutesSinceLocalTime(endedAt: number, startTime: string) {
  const dayOffset = startTime > timeInputValue(endedAt) ? -1 : 0;
  const startDate = dateInputValue(startOfUkDay(dayOffset, endedAt));
  const startedAt = inputsToTimestamp(startDate, startTime);
  if (timeInputValue(startedAt) !== startTime) return Number.NaN;
  return Math.floor((endedAt - startedAt) / 60_000);
}

function calendarDayNumber(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return Number.NaN;
  const [year, month, day] = date.split('-').map(Number);
  const timestamp = Date.UTC(year, month - 1, day);
  const parsed = new Date(timestamp);
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return Number.NaN;
  return Math.floor(timestamp / 86_400_000);
}

export function describeAge(dateOfBirth?: string, language: Language = DEFAULT_LANGUAGE) {
  const t = translator(language);
  if (!dateOfBirth) return t('尚未設定出生日期');
  const todayDay = calendarDayNumber(dateInputValue());
  const birthDay = calendarDayNumber(dateOfBirth);
  if (!Number.isFinite(todayDay) || !Number.isFinite(birthDay)) return t('出生日期未可用');
  if (birthDay > todayDay) return t('出生日期未可用');
  const days = todayDay - birthDay;
  if (days === 0) return t('出生第 1 日');
  if (days < 14) return t('出生第 {0} 日', days + 1);
  if (days < 56) return t('{0} 週 {1} 日', Math.floor(days / 7), days % 7);
  const months = Math.floor(days / 30.4375);
  const remainingDays = Math.max(0, Math.round(days - months * 30.4375));
  return t('{0} 個月 {1} 日', months, remainingDays);
}

export function ageInDays(dateOfBirth?: string) {
  if (!dateOfBirth) return 0;
  const days = calendarDayNumber(dateInputValue()) - calendarDayNumber(dateOfBirth);
  return Number.isFinite(days) ? Math.max(0, days) : 0;
}

export function dateFromBirth(dateOfBirth: string, weeks: number) {
  const [year, month, day] = dateOfBirth.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + weeks * 7, 12));
}

export function ukHour(timestamp = Date.now()) {
  return Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: UK_TIME_ZONE,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(timestamp));
}
