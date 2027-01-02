import assert from 'node:assert/strict';
import test from 'node:test';
import { buildModel } from '../core/model.js';
import { settingsFromEnv } from '../core/settings.js';
import { NOW, allDay, calendar, day, event, timed } from './scenarios.js';

const LA = 'America/Los_Angeles';

function agenda(ics, env = {}, now = NOW) {
  const settings = settingsFromEnv({ TRMNL_TZ: LA, TRMNL_DATE_FORMAT: '%m-%d', TRMNL_TIME_FORMAT: '%H:%M', TRMNL_DAYS: '14', ...env });
  const model = buildModel([ics].flat().map((text) => ({ text })), settings, Date.parse(now));
  assert.equal(model.notice, undefined);
  return model.calendar.map(({ date, events }) => [date, ...events.map(({ summary, start, end }) => (
    [start && (end ? `${start}-${end}` : start), summary].filter(Boolean).join(' ')))].join(' | '));
}
const starting = (zone, offset, time, ...lines) => event('E', `DTSTART;TZID=${zone}:${day(offset)}T${time}00`, 'DURATION:PT1H', ...lines);

test('timed events show in the viewer\'s zone, all-day events on their date', () => {
  assert.deepEqual(agenda(calendar(
    event('Tokyo call', `DTSTART;TZID=Asia/Tokyo:${day(2)}T090000`, `DTEND;TZID=Asia/Tokyo:${day(2)}T100000`),
    event('UTC', `DTSTART:${day(1)}T010000Z`, `DTEND:${day(1)}T020000Z`),
    event('Floating', `DTSTART:${day(0)}T120000`, `DTEND:${day(0)}T130000`),
    allDay('Holiday', 3),
  )), ['03-02 | 12:00-13:00 Floating | 17:00-18:00 UTC', '03-03 | 16:00-17:00 Tokyo call', '03-05 | Holiday']);
});

test('all-day events come first, then by start time, then by name', () => {
  assert.deepEqual(agenda(calendar(timed('B', 0, '0900', '1000'), timed('A', 0, '0900', '1000'), timed('Early', 0, '0800', '1000'), allDay('Day', 0))),
    ['03-02 | Day | 08:00-10:00 Early | 09:00-10:00 A | 09:00-10:00 B']);
});

test('an event over several days shows on each of them', () => {
  assert.deepEqual(agenda(calendar(
    allDay('Trip', -3, 5),
    event('Train', `DTSTART;TZID=${LA}:${day(3)}T220000`, `DTEND;TZID=${LA}:${day(5)}T063000`),
  )), ['03-02 | Trip', '03-03 | Trip', '03-05 | 22:00-… Train', '03-06 | Train', '03-07 | …-06:30 Train']);
});

test('an event that ends at midnight does not reach the next day', () => {
  assert.deepEqual(agenda(calendar(event('Party', `DTSTART;TZID=${LA}:${day(1)}T200000`, `DTEND;TZID=${LA}:${day(2)}T000000`))),
    ['03-03 | 20:00-00:00 Party']);
});

test('missing or odd ends', () => {
  assert.deepEqual(agenda(calendar(
    event('No end', `DTSTART;TZID=${LA}:${day(0)}T090000`),
    event('Date only', `DTSTART;VALUE=DATE:${day(1)}`),
    event('Same end', `DTSTART;VALUE=DATE:${day(2)}`, `DTEND;VALUE=DATE:${day(2)}`),
    event('Backwards', `DTSTART;TZID=${LA}:${day(3)}T090000`, `DTEND;TZID=${LA}:${day(3)}T080000`),
    event('Two days', `DTSTART;VALUE=DATE:${day(4)}`, 'DURATION:P2D'),
    event('', `DTSTART;VALUE=DATE:${day(6)}`),
  )), ['03-02 | 09:00 No end', '03-03 | Date only', '03-04 | Same end', '03-05 | 09:00 Backwards', '03-06 | Two days', '03-07 | Two days', '03-08 | No Title']);
});

test('the window starts today and lasts the given days', () => {
  const ics = calendar(allDay('Yesterday', -1), allDay('Today', 0), allDay('Last', 2), allDay('After', 3));
  assert.deepEqual(agenda(ics, { TRMNL_DAYS: '3' }), ['03-02 | Today', '03-04 | Last']);
});

test('"today" follows the viewer\'s zone', () => {
  const ics = calendar(allDay('Mar 2', 0), allDay('Mar 3', 1));
  assert.deepEqual(agenda(ics, { TRMNL_TZ: 'Asia/Tokyo' }), ['03-03 | Mar 3']);
});

test('recurring events keep their local time when the clocks change', () => {
  assert.deepEqual(agenda(calendar(timed('Gym', -364, '0700', '0800', 'RRULE:FREQ=WEEKLY'))), ['03-02 | 07:00-08:00 Gym', '03-09 | 07:00-08:00 Gym']);
  // Tokyo has no summer time, so its 09:00 moves from 16:00 to 17:00 in Los Angeles.
  assert.deepEqual(agenda(calendar(starting('Asia/Tokyo', -5, '0900', 'RRULE:FREQ=WEEKLY'))), ['03-03 | 16:00-17:00 E', '03-10 | 17:00-18:00 E']);
});

test('a time skipped by the clock change is moved on, a repeated one means its first pass', () => {
  assert.deepEqual(agenda(calendar(starting(LA, 6, '0230'))), ['03-08 | 03:30-04:30 E']);
  assert.deepEqual(agenda(calendar(event('E', `DTSTART;TZID=${LA}:20261101T013000`)), { TRMNL_TZ: 'UTC' }, '2026-11-01T00:00:00Z'), ['11-01 | 08:30 E']);
});

test('EXDATE removes occurrences in any notation', () => {
  const daily = (exdate) => agenda(calendar(timed('E', 0, '0900', '1000', 'RRULE:FREQ=DAILY;COUNT=3', exdate)));
  const expected = ['03-02 | 09:00-10:00 E', '03-04 | 09:00-10:00 E'];
  assert.deepEqual(daily(`EXDATE;TZID=${LA}:${day(1)}T090000`), expected);
  assert.deepEqual(daily(`EXDATE:${day(1)}T170000Z`), expected);
  assert.deepEqual(daily(`EXDATE;VALUE=DATE:${day(1)}`), expected);
  assert.deepEqual(agenda(calendar(allDay('E', 0, 1, 'RRULE:FREQ=DAILY;COUNT=3', `EXDATE;VALUE=DATE:${day(1)}`))), ['03-02 | E', '03-04 | E']);
});

test('RDATE adds occurrences', () => {
  assert.deepEqual(agenda(calendar(timed('E', 0, '0900', '1000', `RDATE;TZID=${LA}:${day(2)}T110000`))), ['03-02 | 09:00-10:00 E', '03-04 | 11:00-12:00 E']);
});

test('UNTIL is inclusive, in UTC or as a date', () => {
  const until = (value) => agenda(calendar(timed('E', 0, '1800', '1900', `RRULE:FREQ=DAILY;UNTIL=${value}`))).length;
  assert.equal(until(`${day(3)}T020000Z`), 3); // 18:00 on day 2 in Los Angeles
  assert.equal(until(`${day(3)}T015959Z`), 2);
  assert.equal(until(day(2)), 3);
  assert.equal(until(day(-1)), 0); // ended before it began
});

test('rules by position, interval and month end', () => {
  const rule = (offset, text) => agenda(calendar(allDay('E', offset, 1, `RRULE:${text}`)), { TRMNL_DAYS: '92' }).map((line) => line.slice(0, 5));
  assert.deepEqual(rule(1, 'FREQ=MONTHLY;BYDAY=1TU'), ['03-03', '04-07', '05-05']);
  assert.deepEqual(rule(25, 'FREQ=MONTHLY;BYDAY=-1FR'), ['03-27', '04-24', '05-29']);
  assert.deepEqual(rule(29, 'FREQ=MONTHLY;BYMONTHDAY=31'), ['03-31', '05-31']);
  assert.deepEqual(rule(-14, 'FREQ=WEEKLY;INTERVAL=4'), ['03-16', '04-13', '05-11']);
});

test('a changed occurrence replaces the original, wherever it moved', () => {
  const series = (...lines) => calendar(
    ['BEGIN:VEVENT', 'UID:s', 'SUMMARY:Class', `DTSTART;TZID=${LA}:${day(0)}T090000`, 'DURATION:PT1H', 'RRULE:FREQ=WEEKLY', 'END:VEVENT'].join('\r\n'),
    ['BEGIN:VEVENT', 'UID:s', ...lines, 'END:VEVENT'].join('\r\n'),
  );
  assert.deepEqual(agenda(series('SUMMARY:Moved', `RECURRENCE-ID:${day(7)}T160000Z`, `DTSTART;TZID=${LA}:${day(8)}T100000`, 'DURATION:PT1H')),
    ['03-02 | 09:00-10:00 Class', '03-10 | 10:00-11:00 Moved']);
  // From after the window into it.
  assert.deepEqual(agenda(series('SUMMARY:Early', `RECURRENCE-ID;TZID=${LA}:${day(21)}T090000`, `DTSTART;TZID=${LA}:${day(3)}T100000`, 'DURATION:PT1H')),
    ['03-02 | 09:00-10:00 Class', '03-05 | 10:00-11:00 Early', '03-09 | 09:00-10:00 Class']);
  assert.deepEqual(agenda(series('STATUS:CANCELLED', `RECURRENCE-ID;TZID=${LA}:${day(7)}T090000`, `DTSTART;TZID=${LA}:${day(7)}T090000`)),
    ['03-02 | 09:00-10:00 Class']);
});

test('cancelled events are hidden and older revisions ignored', () => {
  const revision = (sequence, summary, offset) => ['BEGIN:VEVENT', 'UID:r', `SEQUENCE:${sequence}`, `SUMMARY:${summary}`, `DTSTART;VALUE=DATE:${day(offset)}`, 'END:VEVENT'].join('\r\n');
  assert.deepEqual(agenda(calendar(allDay('Off', 0, 1, 'STATUS:CANCELLED'), revision(1, 'New', 2), revision(0, 'Old', 1))), ['03-04 | New']);
});

test('zones the runtime does not know come from VTIMEZONE', () => {
  const zone = ['BEGIN:VTIMEZONE', 'TZID:Office',
    'BEGIN:STANDARD', 'DTSTART:16011104T020000', 'RRULE:FREQ=YEARLY;BYDAY=1SU;BYMONTH=11', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'END:STANDARD',
    'BEGIN:DAYLIGHT', 'DTSTART:16010311T020000', 'RRULE:FREQ=YEARLY;BYDAY=2SU;BYMONTH=3', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'END:DAYLIGHT',
    'END:VTIMEZONE'].join('\r\n');
  assert.deepEqual(agenda(calendar(zone, starting('Office', 2, '1200', 'RRULE:FREQ=WEEKLY')), { TRMNL_TZ: 'UTC' }), ['03-04 | 17:00-18:00 E', '03-11 | 16:00-17:00 E']);
  assert.deepEqual(agenda(calendar(starting('/example.org/2020/America/New_York', 2, '1200'))), ['03-04 | 09:00-10:00 E']);
});

test('a broken event costs only itself', () => {
  assert.deepEqual(agenda(calendar(
    event('Bad date', 'DTSTART:tomorrow'), event('No start'), event('Bad line', `DTSTART:${day(0)}T010000Z`, 'nonsense'),
    allDay('Bad rule', 0, 1, 'RRULE:FREQ=SOMETIMES'), allDay('Good', 1),
  )).at(-1), '03-03 | Good');
});

test('an alarm\'s own properties do not leak into its event', () => {
  assert.deepEqual(agenda(calendar(timed('E', 0, '0900', '1000', 'BEGIN:VALARM', 'SUMMARY:Alarm', 'TRIGGER:-PT15M', 'DURATION:PT5M', 'END:VALARM'))), ['03-02 | 09:00-10:00 E']);
});

test('folded lines, bare newlines and escapes are read', () => {
  const ics = calendar(timed('One\\, two\\; three\\nfour and a long\r\n  tail', 0, '0900', '1000')).replace(/\r\n/g, '\n');
  assert.deepEqual(agenda(ics), ['03-02 | 09:00-10:00 One, two; three four and a long tail']);
});

test('endless and impossible rules finish', { timeout: 5000 }, () => {
  agenda(calendar(timed('Tick', -3650, '0000', '0001', 'RRULE:FREQ=SECONDLY'), allDay('Never', 0, 1, 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=31')));
});

test('several calendars merge, even with the same UIDs', () => {
  const one = (summary) => calendar(['BEGIN:VEVENT', 'UID:same', `SUMMARY:${summary}`, `DTSTART;VALUE=DATE:${day(0)}`, 'END:VEVENT'].join('\r\n'));
  assert.deepEqual(agenda([one('A'), one('B')]), ['03-02 | A | B']);
});

test('several calendars may each name their CALSCALE and a time zone of their own', () => {
  const inZone = (zone, summary) => calendar(
    'CALSCALE:GREGORIAN', `X-WR-TIMEZONE:${zone}`,
    event(summary, `DTSTART;TZID=${zone}:${day(0)}T100000`, `DTEND;TZID=${zone}:${day(0)}T110000`),
  );
  assert.deepEqual(agenda([inZone('Europe/Rome', 'A'), inZone('Europe/Rome', 'B')]), ['03-02 | 01:00-02:00 A | 01:00-02:00 B']);
  assert.deepEqual(agenda([inZone('Europe/Rome', 'Rome'), inZone('America/New_York', 'New York')]),
    ['03-02 | 01:00-02:00 Rome | 07:00-08:00 New York']);
});
