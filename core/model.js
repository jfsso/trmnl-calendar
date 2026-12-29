import { readEvents } from './ics.js';
import { strftime } from './strftime.js';
import { DAY, ianaZone } from './zone.js';

const MAX_SUMMARY = 120;
const CONTINUES = '…';

/**
 * The merge variables every strategy sends to the templates:
 *
 *   { title, updated_at, columns, text_size, spacing, max_lines, omitted?, notice?, calendar: [{ date, events: [{ summary, start?, end? }] }] }
 *
 * An all-day event has no start; one without a duration has no end. "…" marks a
 * timed event that began on an earlier day or goes on to the next.
 *
 * feeds: one { text } or { error } per calendar, in order.
 */
export function buildModel(feeds, settings, now = Date.now()) {
  const zone = ianaZone(settings.timezone);
  if (!zone) throw new Error(`Unknown time zone "${settings.timezone}"`);
  const { locale, days } = settings;
  const today = Math.floor(zone.toWall(now) / DAY) * DAY;
  const lastDay = today + days * DAY;

  const problems = [];
  const events = feeds.flatMap((feed, index) => {
    try {
      if (feed.error) throw new Error(feed.error);
      return readEvents(feed.text, { zone, firstDay: today, lastDay });
    } catch (error) {
      problems.push(feeds.length > 1 ? `Calendar ${index + 1}: ${error.message}` : `Calendar: ${error.message}`);
      return [];
    }
  });

  const byDay = new Map();
  for (const event of events) {
    for (const [day, entry] of perDay(event, zone, settings.timeFormat, locale)) {
      if (day < today || day >= lastDay) continue;
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day).push(entry);
    }
  }

  const calendar = [...byDay.keys()].sort((a, b) => a - b).map((day) => ({
    date: strftime(settings.dateFormat, day, locale),
    events: byDay.get(day).sort(compare).map(({ order, ...entry }) => entry),
  }));

  return {
    title: settings.title,
    updated_at: strftime(settings.updatedAtFormat, zone.toWall(now), locale),
    columns: settings.columns,
    text_size: settings.textSize,
    spacing: settings.spacing,
    max_lines: settings.maxLines,
    ...(problems.length > 0 && { notice: problems.join(' / ') }),
    ...(problems.length > 0 && problems.length === feeds.length && { failed: true }),
    calendar,
  };
}

function* perDay({ summary, allDay, start, end }, zone, timeFormat, locale) {
  const label = clip(summary) || 'No Title';
  const from = allDay ? start : zone.toWall(start);
  const to = allDay ? end : zone.toWall(end);
  const firstDay = Math.floor(from / DAY) * DAY;
  const lastDay = to > from ? Math.floor((to - 1) / DAY) * DAY : firstDay;
  const time = (wall) => strftime(timeFormat, wall, locale);

  for (let day = firstDay; day <= lastDay; day += DAY) {
    const begins = day === firstDay;
    const ends = day === lastDay;
    if (allDay || (!begins && !ends)) yield [day, { order: -Infinity, summary: label }];
    else if (end === start) yield [day, { order: from, summary: label, start: time(from) }];
    else {
      yield [day, {
        order: begins ? from : day,
        summary: label,
        start: begins ? time(from) : CONTINUES,
        end: ends ? time(to) : CONTINUES,
      }];
    }
  }
}

function compare(a, b) {
  if (a.order !== b.order) return a.order < b.order ? -1 : 1;
  if (a.summary === b.summary) return 0;
  return a.summary < b.summary ? -1 : 1;
}

function clip(text) {
  const characters = [...text];
  return characters.length > MAX_SUMMARY ? `${characters.slice(0, MAX_SUMMARY - 1).join('')}…` : text;
}

/** Size of the model as TRMNL stores it: UTF-8 JSON, with &, < and > escaped as Rails does. */
export function jsonSize(value) {
  const json = JSON.stringify(value);
  return new TextEncoder().encode(json).length + 5 * (json.match(/[&<>]/g)?.length ?? 0);
}

/**
 * Drops events from the far end until the model fits. Returns { model, dropped }; the
 * model says how many as "omitted", for the count on the screen.
 */
export function fitTo(limit, model) {
  if (jsonSize(model) <= limit) return { model, dropped: 0 };
  const { calendar, ...rest } = model;
  let room = limit - jsonSize({ ...rest, omitted: 99999, calendar: [] });
  const kept = [];
  let full = room < 0;
  let dropped = 0;
  for (const { date, events } of calendar) {
    const day = { date, events: [] };
    let cost = jsonSize(day) + 1;
    for (const event of events) {
      cost += jsonSize(event) + 1;
      full ||= cost > room;
      if (full) dropped += 1;
      else {
        day.events.push(event);
        room -= cost;
        cost = 0;
      }
    }
    if (day.events.length > 0) kept.push(day);
  }
  return { model: { ...rest, omitted: dropped, calendar: kept }, dropped };
}
