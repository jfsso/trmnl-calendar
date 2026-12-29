// strftime over a wall value, with names and %x/%X from Intl. Python-style
// formats keep working, e.g. "%Y-%m-%d (%a)" with ja_JP.UTF-8.
export function strftime(format, wall, locale) {
  const d = new Date(wall);
  const pad = (n, width = 2, fill = '0') => String(n).padStart(width, fill);
  const intl = (options) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(d);
  const hour = d.getUTCHours();
  const hour12 = hour % 12 || 12;

  const codes = {
    Y: () => d.getUTCFullYear(), y: () => pad(d.getUTCFullYear() % 100),
    m: () => pad(d.getUTCMonth() + 1), d: () => pad(d.getUTCDate()), e: () => pad(d.getUTCDate(), 2, ' '),
    H: () => pad(hour), I: () => pad(hour12), M: () => pad(d.getUTCMinutes()), S: () => pad(d.getUTCSeconds()),
    p: () => (hour < 12 ? 'AM' : 'PM'),
    a: () => intl({ weekday: 'short' }), A: () => intl({ weekday: 'long' }),
    b: () => intl({ month: 'short' }), B: () => intl({ month: 'long' }),
    j: () => pad(Math.floor((wall - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1, 3),
    F: () => strftime('%Y-%m-%d', wall, locale), R: () => strftime('%H:%M', wall, locale),
    x: () => intl({ dateStyle: 'short' }), X: () => intl({ timeStyle: 'short' }),
    '%': () => '%',
  };
  codes.h = codes.b;
  // "%-d" drops the padding, as in glibc.
  return format.replace(/%(-?)([a-zA-Z%])/g, (whole, bare, code) => {
    if (!codes[code]) return whole;
    const value = String(codes[code]());
    return bare ? value.replace(/^[0 ]+(?=.)/, '') : value;
  });
}

/** "ja_JP.UTF-8" -> "ja-JP"; anything Intl does not accept -> "en-US". */
export function toLocale(name) {
  try {
    return Intl.getCanonicalLocales(String(name || 'en-US').split(/[.@]/)[0].replace(/_/g, '-'))[0];
  } catch {
    return 'en-US';
  }
}
