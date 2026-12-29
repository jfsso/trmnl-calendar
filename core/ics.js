import ICAL from 'ical.js';
import { DAY, UTC, ianaZone, makeZone } from './zone.js';

// ical.js parses properties and steps through RRULEs. Everything that depends on
// time zones (UNTIL, EXDATE, RECURRENCE-ID, durations) is compared here as instants.

// TRMNL gives a transform 128 MB, so descriptions, attendees and alarms are never parsed.
const USED = /^(?:BEGIN|END|UID|SEQUENCE|STATUS|SUMMARY|DTSTART|DTEND|DURATION|RRULE|RDATE|EXDATE|RECURRENCE-ID)[;:]/i;

const MAX_STEPS = 50000; // stops FREQ=SECONDLY and rules that never leave the past

/**
 * Occurrences of the calendar's events that touch the days from firstDay up to
 * (not including) lastDay, both given as midnight wall values in `zone`.
 *
 * Timed:   { summary, allDay: false, start, end }  as instants
 * All-day: { summary, allDay: true, start, end }   as wall midnights, end exclusive
 */
export function readEvents(text, { zone, firstDay, lastDay }) {
  if (!/^BEGIN:VCALENDAR/im.test(text)) throw new Error('not an ICS calendar');
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '');
  const context = { zone, firstDay, lastDay, zones: readTimezones(lines) };

  const series = new Map();
  for (const component of parseBlocks(lines, 'VEVENT', onlyUsed)) {
    const event = attempt(() => readEvent(component, context));
    if (!event) continue;
    const uid = event.uid || Symbol('no uid');
    if (!series.has(uid)) series.set(uid, { masters: [], overrides: new Map() });
    const { masters, overrides } = series.get(uid);
    if (event.recurrenceId === null) addMaster(masters, event);
    else if (!(overrides.get(event.recurrenceId)?.sequence > event.sequence)) overrides.set(event.recurrenceId, event);
  }

  const found = [];
  for (const { masters, overrides } of series.values()) {
    for (const master of masters) {
      if (master.cancelled) continue;
      for (const start of attempt(() => occurrences(master, context)) ?? []) {
        if (!overrides.has(keyOf(start, master.allDay))) found.push(at(master, start));
      }
    }
    for (const event of overrides.values()) if (!event.cancelled) found.push(at(event, event.start));
  }
  return found.filter((event) => inWindow(event, context));
}

function* parseBlocks(lines, name, prepare = (block) => block) {
  // One block at a time, so a broken event costs only itself.
  for (const [block] of lines.matchAll(new RegExp(`^BEGIN:${name}$[\\s\\S]*?^END:${name}$`, 'gim'))) {
    const component = attempt(() => new ICAL.Component(ICAL.parse(prepare(block))));
    if (component) yield component;
  }
}

const onlyUsed = (block) => block
  .replace(/^BEGIN:VALARM$[\s\S]*?^END:VALARM$/gim, '')
  .split('\n').filter((line) => USED.test(line)).join('\n');

function attempt(fn) {
  try { return fn(); } catch { return null; }
}

function readTimezones(lines) {
  const zones = new Map();
  for (const component of parseBlocks(lines, 'VTIMEZONE')) {
    const timezone = new ICAL.Timezone(component);
    zones.set(timezone.tzid, makeZone(timezone.tzid, (instant) => {
      // utcOffset() wants local time; standard time is close enough to find the right rule.
      const guess = timezone.utcOffset(icalTime(instant)) * 1000;
      return timezone.utcOffset(icalTime(instant + guess)) * 1000;
    }));
  }
  return zones;
}

function icalTime(wall) {
  const d = new Date(wall);
  return new ICAL.Time({
    year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(),
    hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds(),
  });
}

function zoneOf(property, value, { zone, zones }) {
  if (value.zone === ICAL.Timezone.utcTimezone) return UTC;
  const tzid = property.getParameter('tzid');
  if (!tzid) return zone; // floating times happen at the viewer's local time
  return ianaZone(tzid) ?? zones.get(tzid) ?? ianaZone(tzid.match(/[A-Za-z_]+\/[A-Za-z_/+-]+$/)?.[0]) ?? zone;
}

const wallOf = (t) => Date.UTC(t.year, t.month - 1, t.day, t.isDate ? 0 : t.hour, t.isDate ? 0 : t.minute, t.isDate ? 0 : t.second);
const keyOf = (start, allDay) => (allDay ? `d${start}` : start);

/** A date property's values as { time, allDay }: a wall midnight, or an instant. */
function moments(property, context) {
  return property.getValues().map((value) => {
    const time = value.start ?? value; // an RDATE may be a period
    if (time.isDate) return { time: wallOf(time), allDay: true };
    return { time: zoneOf(property, time, context).toInstant(wallOf(time)), allDay: false };
  });
}

function readEvent(component, context) {
  const first = (name) => component.getFirstProperty(name);
  const startProperty = first('dtstart');
  const [{ time: start, allDay }] = moments(startProperty, context);

  let duration = allDay ? DAY : 0;
  if (first('dtend')) duration = moments(first('dtend'), context)[0].time - start;
  else if (first('duration')) duration = first('duration').getFirstValue().toSeconds() * 1000;
  if (allDay) duration = Math.max(DAY, Math.round(duration / DAY) * DAY);

  const recurrence = first('recurrence-id') && moments(first('recurrence-id'), context)[0];
  const repeats = ['rrule', 'rdate', 'exdate'].some((name) => component.hasProperty(name));
  return {
    start, allDay,
    component: repeats ? component : null,
    duration: Math.max(0, duration),
    startValue: startProperty.getFirstValue(),
    zone: allDay ? UTC : zoneOf(startProperty, startProperty.getFirstValue(), context),
    uid: component.getFirstPropertyValue('uid'),
    sequence: Number(component.getFirstPropertyValue('sequence')) || 0,
    recurrenceId: recurrence ? keyOf(recurrence.time, recurrence.allDay) : null,
    cancelled: String(component.getFirstPropertyValue('status')).toUpperCase() === 'CANCELLED',
    summary: String(component.getFirstPropertyValue('summary') ?? '').replace(/\s+/g, ' ').trim(),
  };
}

// Some exports repeat an event for each revision; the highest SEQUENCE is the current one.
function addMaster(masters, event) {
  const twin = masters.findIndex((m) => m.sequence !== event.sequence || m.start === event.start);
  if (twin < 0) masters.push(event);
  else if (event.sequence >= masters[twin].sequence) masters[twin] = event;
}

function occurrences(event, context) {
  const { component, start, allDay, zone } = event;
  if (!component) return [start];
  const starts = new Set();
  const list = (name) => component.getAllProperties(name).flatMap((p) => moments(p, context));

  // DTSTART counts even when it does not match the rule, unless the rule ended before it.
  const rules = component.getAllProperties('rrule').map((p) => ({ rule: p.getFirstValue(), last: lastStart(p.getFirstValue(), event) }));
  if (rules.length === 0 || rules.some(({ last }) => last >= start)) starts.add(start);
  for (const { rule, last } of rules) for (const time of expand(rule, last, event, context)) starts.add(time);
  for (const { time } of list('rdate')) starts.add(time);
  for (const excluded of list('exdate')) {
    if (excluded.allDay === allDay) starts.delete(excluded.time);
    // A date-only EXDATE on a timed event removes that whole day.
    else for (const time of starts) if (Math.floor(zone.toWall(time) / DAY) * DAY === excluded.time) starts.delete(time);
  }
  return starts;
}

/** The rule's UNTIL as a comparable time, or Infinity. */
function lastStart({ until }, { allDay, zone }) {
  if (!until) return Infinity;
  if (allDay) return Math.floor(wallOf(until) / DAY) * DAY;
  if (until.isDate) return zone.toInstant(wallOf(until) + DAY - 1000);
  return (until.zone === ICAL.Timezone.utcTimezone ? UTC : zone).toInstant(wallOf(until));
}

function* expand(rule, last, { startValue, duration, zone }, { firstDay, lastDay }) {
  const recur = rule.clone();
  recur.until = null;
  const from = icalTime(wallOf(startValue));
  from.isDate = startValue.isDate;
  const iterator = recur.iterator(from);
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const next = iterator.next();
    if (!next) return;
    const wall = wallOf(next);
    if (wall > lastDay + 2 * DAY) return; // two days cover any pair of zones
    if (wall + duration < firstDay - 2 * DAY) continue;
    const time = zone.toInstant(wall);
    if (time > last) return;
    yield time;
  }
}

const at = ({ summary, allDay, duration }, start) => ({ summary, allDay, start, end: start + duration });

function inWindow({ allDay, start, end }, { zone, firstDay, lastDay }) {
  const from = allDay ? start : zone.toWall(start);
  const to = allDay ? end : zone.toWall(end);
  return from < lastDay && (to > firstDay || (from === to && from >= firstDay));
}
