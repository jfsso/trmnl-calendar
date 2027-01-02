// Day and month names and short date patterns, from Unicode CLDR: the locale database that
// Node carries and Intl reads. TRMNL's Node has English only, so scripts/build.js reads
// BUNDLED_LOCALES in a full Node and puts them into the transform as BUNDLED_NAMES.
/* global BUNDLED_NAMES */
const bundled = typeof BUNDLED_NAMES === 'undefined' ? {} : BUNDLED_NAMES;

export const BUNDLED_LOCALES = ['en-GB', 'cs', 'da', 'de', 'es', 'fi', 'fr', 'hu', 'id', 'it', 'ja', 'ko', 'nb', 'nl', 'pl', 'pt', 'ro', 'ru', 'sv', 'tr', 'uk', 'zh', 'zh-TW'];

const SUNDAY = Date.UTC(2026, 2, 1);
const DAY = 86400000;

/** { a, A, b, B: names by weekday from Sunday or by month; x, X: strftime patterns } */
export function readNames(locale) {
  const format = (options) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options });
  const days = (weekday) => Array.from({ length: 7 }, (_, i) => format({ weekday }).format(SUNDAY + i * DAY));
  // With a day beside it, so languages that decline month names give the form used in dates.
  // Japanese and Chinese give a bare number there; on its own the name is whole ("3月").
  const months = (month) => Array.from({ length: 12 }, (_, i) => {
    const first = Date.UTC(2026, i, 1);
    const { value } = format({ month, day: 'numeric' }).formatToParts(first).find((part) => part.type === 'month');
    return /^\d+$/.test(value) ? format({ month }).format(first) : value;
  });
  // %p is AM or PM, so only English may keep a 12-hour clock.
  const twelve = locale.startsWith('en') && format({ hour: 'numeric' }).resolvedOptions().hour12;
  const pattern = (options) => format(options).formatToParts(Date.UTC(2026, 0, 2, 3, 4)).map(({ type, value }) => {
    const code = { year: value.length === 2 ? 'y' : 'Y', month: 'm', day: 'd', hour: twelve ? 'I' : 'H', minute: 'M', dayPeriod: 'p' }[type];
    if (!code) return value.replace(/\s/g, ' '); // CLDR's narrow spaces are not in every screen font
    return value.length === 1 ? `%-${code}` : `%${code}`;
  }).join('');
  return {
    a: days('short'), A: days('long'), b: months('short'), B: months('long'),
    x: pattern({ dateStyle: 'short' }),
    X: pattern({ hour: 'numeric', minute: '2-digit', hourCycle: twelve ? 'h12' : 'h23' }),
  };
}

/** "ja-JP" -> "ja", "zh-Hant-HK" -> "zh-TW": the bundled locale that stands for this one. */
export function bundledFor(locale) {
  const [language, ...rest] = locale.split('-');
  if (language === 'en') return ['US', 'CA', undefined].includes(rest.at(-1)) ? undefined : 'en-GB';
  if (language === 'zh') return rest.some((part) => ['TW', 'HK', 'MO', 'Hant'].includes(part)) ? 'zh-TW' : 'zh';
  return language === 'no' || language === 'nn' ? 'nb' : language;
}

const cache = new Map();
export function namesFor(locale) {
  if (!cache.has(locale)) cache.set(locale, bundled[bundledFor(locale)] ?? readNames(locale));
  return cache.get(locale);
}
