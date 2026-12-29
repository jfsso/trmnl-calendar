import { toLocale } from './strftime.js';

// Both sources give strings; blank means "use the default".
function normalize({ urls, days, columns, locale, ...rest }) {
  const integer = (value, fallback, min, max) => {
    const n = Number.parseInt(value, 10);
    return Number.isNaN(n) ? fallback : Math.min(max, Math.max(min, n));
  };
  return {
    urls: String(urls ?? '').split(/[\s,]+/).filter(Boolean).map((url) => url.replace(/^webcals?:/i, 'https:')),
    days: integer(days, 30, 1, 366),
    columns: integer(columns, 5, 1, 8),
    locale: toLocale(locale),
    title: rest.title || 'Calendar',
    timezone: rest.timezone || 'UTC',
    dateFormat: rest.dateFormat || '%x (%a)',
    timeFormat: rest.timeFormat || '%H:%M',
    updatedAtFormat: rest.updatedAtFormat || '%x %X',
  };
}

/** The variable names of the earlier Python version, so an existing .env keeps working. */
export const settingsFromEnv = (env) => normalize({
  urls: env.TRMNL_ICS_URL,
  days: env.TRMNL_DAYS,
  columns: env.TRMNL_NUMBER_COLUMNS,
  locale: env.TRMNL_LOCALE,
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
    title: fields.title || trmnl.plugin_settings?.instance_name,
    timezone: fields.timezone || trmnl.user?.time_zone_iana,
    dateFormat: fields.date_format,
    timeFormat: fields.time_format,
    updatedAtFormat: fields.updated_at_format,
  });
}
