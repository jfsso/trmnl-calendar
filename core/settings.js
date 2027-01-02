import { bundledFor } from './names.js';
import { toLocale } from './strftime.js';

// Both sources give strings; blank means "use the default".
const TEXT_SIZES = ['small', 'medium', 'large'];
const SPACINGS = ['compact', 'normal', 'relaxed'];

/** "Mon, Feb 2" and "6:30PM" in American English, "Mon, 2 Feb" and "18:30" in British; elsewhere the language's own short date. */
function defaultFormats(locale) {
  if (locale.split('-')[0] !== 'en') return { date: '%x (%a)', time: '%H:%M' };
  return bundledFor(locale) ? { date: '%a, %-d %b', time: '%H:%M' } : { date: '%a, %b %-d', time: '%-I:%M%p' };
}

function normalize({ urls, days, columns, locale, textSize, spacing, maxLines, ...rest }) {
  const choice = (value, options, fallback) => options.find((option) => option === String(value).toLowerCase()) ?? fallback;
  const integer = (value, fallback, min, max) => {
    const n = Number.parseInt(value, 10);
    return Number.isNaN(n) ? fallback : Math.min(max, Math.max(min, n));
  };
  const language = toLocale(locale);
  const formats = defaultFormats(language);
  return {
    urls: String(urls ?? '').split(/[\s,]+/).filter(Boolean).map((url) => url.replace(/^webcals?:/i, 'https:')),
    days: integer(days, 90, 1, 366),
    columns: integer(columns, 5, 1, 8),
    locale: language,
    textSize: choice(textSize, TEXT_SIZES, 'medium'),
    spacing: choice(spacing, SPACINGS, 'compact'),
    maxLines: integer(maxLines, 2, 1, 5),
    title: rest.title || 'Calendar',
    timezone: rest.timezone || 'UTC',
    dateFormat: rest.dateFormat || formats.date,
    timeFormat: rest.timeFormat || formats.time,
    updatedAtFormat: rest.updatedAtFormat || '%x %X',
  };
}

/** The variable names of the earlier Python version, so an existing .env keeps working. */
export const settingsFromEnv = (env) => normalize({
  urls: env.TRMNL_ICS_URL,
  days: env.TRMNL_DAYS,
  columns: env.TRMNL_NUMBER_COLUMNS,
  locale: env.TRMNL_LOCALE,
  textSize: env.TRMNL_TEXT_SIZE,
  spacing: env.TRMNL_SPACING,
  maxLines: env.TRMNL_MAX_LINES,
  title: env.TRMNL_TITLE,
  timezone: env.TRMNL_TZ,
  dateFormat: env.TRMNL_DATE_FORMAT,
  timeFormat: env.TRMNL_TIME_FORMAT,
  updatedAtFormat: env.TRMNL_UPDATED_AT_FORMAT,
});

/** The plugin's form fields, as a TRMNL transform receives them. */
export function settingsFromTrmnl(trmnl = {}) {
  const fields = trmnl.plugin_settings?.custom_fields_values ?? {};
  return normalize({
    urls: fields.ics_url,
    days: fields.days,
    columns: fields.columns,
    locale: fields.locale || trmnl.user?.locale,
    textSize: fields.text_size,
    spacing: fields.spacing,
    maxLines: fields.max_lines,
    title: fields.title || trmnl.plugin_settings?.instance_name,
    timezone: fields.timezone || trmnl.user?.time_zone_iana,
    dateFormat: fields.date_format,
    timeFormat: fields.time_format,
    updatedAtFormat: fields.updated_at_format,
  });
}
