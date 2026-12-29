// Wall-clock <-> instant conversion. A "wall" value is a local date and time
// stored as if it were UTC milliseconds, so plain arithmetic works on it.
export const DAY = 86400000;

const cache = new Map();

/** The zone for an IANA name, or null when the runtime does not know it. */
export function ianaZone(name) {
  if (!name) return null;
  if (cache.has(name)) return cache.get(name);
  let zone = null;
  try {
    const format = new Intl.DateTimeFormat('en-US', {
      timeZone: name, hourCycle: 'h23', era: 'short',
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    const offsets = new Map();
    zone = makeZone(name, (instant) => {
      const key = Math.floor(instant / 900000); // offsets only change on quarter hours
      if (!offsets.has(key)) offsets.set(key, offsetAt(format, key * 900000));
      return offsets.get(key);
    });
  } catch { /* unknown name */ }
  cache.set(name, zone);
  return zone;
}

function offsetAt(format, instant) {
  const p = {};
  for (const { type, value } of format.formatToParts(instant)) p[type] = value;
  return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - instant;
}

export function makeZone(name, offset) {
  return {
    name,
    toWall: (instant) => instant + offset(instant),
    // RFC 5545: a repeated hour means its first pass, a skipped one uses the offset before the gap.
    toInstant(wall) {
      const before = offset(wall - DAY);
      const after = offset(wall + DAY);
      if (before === after || offset(wall - before) === before) return wall - before;
      return offset(wall - after) === after ? wall - after : wall - before;
    },
  };
}

export const UTC = { name: 'UTC', toWall: (t) => t, toInstant: (t) => t };
