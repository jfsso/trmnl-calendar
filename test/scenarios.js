// Generated calendars. The unit tests check the data they produce, and the
// screenshot tests draw them. Every scenario runs at NOW, a Monday morning
// in Los Angeles, six days before the clocks change there.
export const NOW = '2026-03-02T17:00:00Z';

const two = (n) => String(n).padStart(2, '0');
/** day("2026-03-02", 3) -> "20260305" */
export function day(offset) {
  const d = new Date(Date.UTC(2026, 2, 2 + offset));
  return `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}`;
}

let uid = 0;
export const event = (summary, ...lines) => [
  'BEGIN:VEVENT', `UID:${(uid += 1)}@test`, 'DTSTAMP:20260101T000000Z', `SUMMARY:${summary}`, ...lines, 'END:VEVENT',
].join('\r\n');
export const timed = (summary, offset, from, to, ...lines) => event(
  summary, `DTSTART;TZID=America/Los_Angeles:${day(offset)}T${from}00`, `DTEND;TZID=America/Los_Angeles:${day(offset)}T${to}00`, ...lines,
);
export const allDay = (summary, offset, length = 1, ...lines) => event(
  summary, `DTSTART;VALUE=DATE:${day(offset)}`, `DTEND;VALUE=DATE:${day(offset + length)}`, ...lines,
);
export const calendar = (...parts) => [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//trmnl-calendar//test//EN', ...parts, 'END:VCALENDAR', '',
].join('\r\n');

const household = [
  timed('Morning Yoga', 0, '0700', '0800', 'RRULE:FREQ=WEEKLY;BYDAY=TU,TH'),
  timed('Gym', 0, '1800', '2000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR'),
  allDay('Garbage Collection', 2, 1, 'RRULE:FREQ=WEEKLY'),
  timed('Dentist', 3, '1430', '1515'),
  allDay('Spring Break', 7, 5),
  timed('Dinner with Family', 5, '1700', '2000'),
];

// The README's pictures: busy enough to fill a screen.
const sample = {
  feeds: [calendar(
    timed('Gym', 0, '1800', '1900', 'RRULE:FREQ=WEEKLY;BYDAY=MO,FR'),
    timed('Morning Yoga', 1, '0700', '0800', 'RRULE:FREQ=WEEKLY'),
    allDay('Garbage Collection', 2, 1, 'RRULE:FREQ=WEEKLY'),
    timed('Piano Lesson', 2, '1600', '1700', 'RRULE:FREQ=WEEKLY'),
    timed('Dentist', 3, '1430', '1515'),
    timed('Soccer Practice', 5, '0930', '1100', 'RRULE:FREQ=WEEKLY'),
    timed('Dinner with Grandma', 5, '1700', '2000'),
    timed('Farmers Market', 6, '1000', '1130', 'RRULE:FREQ=WEEKLY;INTERVAL=2'),
    timed('Parent-Teacher Conference', 8, '1530', '1600'),
    timed('Book Club', 10, '1900', '2100', 'RRULE:FREQ=WEEKLY;INTERVAL=2'),
    allDay("Mia's Birthday", 12),
    allDay("St. Patrick's Day", 15),
    timed('Car Service', 17, '0800', '0900'),
    allDay('Spring Break', 21, 5),
    timed('Flight to Chicago', 21, '0915', '1340'),
    timed('Jazz Concert', 26, '2000', '2230'),
    allDay('Library Books Due', 29),
    allDay('Easter Sunday', 34),
  )],
  fields: { days: '60', date_format: '%a, %b %-d' },
};
const sampleJapanese = {
  feeds: [calendar(
    allDay('燃えるゴミ', 0, 1, 'RRULE:FREQ=WEEKLY;BYDAY=MO,TH'),
    timed('歯医者の予約', 1, '1430', '1515'),
    timed('ピアノのレッスン', 2, '1600', '1700', 'RRULE:FREQ=WEEKLY'),
    timed('保護者会', 4, '1000', '1200'),
    timed('サッカーの練習', 5, '0930', '1100', 'RRULE:FREQ=WEEKLY'),
    timed('美容院', 8, '1300', '1400'),
    timed('おばあちゃんと夕食', 13, '1800', '2000'),
    allDay('春分の日', 18),
    timed('お花見', 27, '1100', '1500'),
  )],
  fields: { days: '60', locale: 'ja-JP', date_format: '%-m月%-d日 (%a)', title: '予定表' },
};

export const scenarios = {
  sample,
  sample_japanese: sampleJapanese,
  household: { feeds: [calendar(...household)] },
  empty: { feeds: [calendar()] },
  one_event: { feeds: [calendar(timed('Dentist', 1, '1430', '1515'))] },
  busy: {
    feeds: [calendar(...Array.from({ length: 14 }, (_, d) => Array.from({ length: 9 }, (_, n) => (
      timed(`Meeting ${d + 1}.${n + 1}`, d, `${two(8 + n)}00`, `${two(8 + n)}45`)))).flat())],
  },
  long_titles: {
    feeds: [calendar(
      timed('Quarterly planning review with the entire product organisation and several invited guests', 0, '1000', '1130'),
      timed('Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichen', 0, '1300', '1400'),
      allDay('Conference on very long all day event names that never seem to come to an end at all', 1, 2),
      timed('https://example.com/a/very/long/link/without/any/spaces/in/it', 2, '0900', '0930'),
      event('x'.repeat(400), `DTSTART;VALUE=DATE:${day(3)}`),
    )],
  },
  // Names that come close to a line's or the clamp's end at many different widths.
  long_names: {
    feeds: [calendar(...Array.from({ length: 40 }, (_, i) => {
      const words = 'Quarterly planning workshop and budget review Orthodontist appointment for Emma Parent-teacher conference with Ms. Alvarez Violin recital rehearsal Neighborhood association meeting downtown'.split(' ');
      const name = Array.from({ length: 2 + (i % 6) }, (__, n) => words[(i * 7 + n * 5) % words.length]).join(' ');
      return timed(name, Math.floor(i / 3), `${two(8 + (i % 3) * 3)}00`, `${two(9 + (i % 3) * 3)}30`);
    }))],
  },
  multi_day: {
    feeds: [calendar(
      allDay('Trip to Kyoto', -3, 6),
      event('Night Train', `DTSTART;TZID=America/Los_Angeles:${day(1)}T220000`, `DTEND;TZID=America/Los_Angeles:${day(3)}T063000`),
      event('New Year Party', `DTSTART;TZID=America/Los_Angeles:${day(5)}T200000`, `DTEND;TZID=America/Los_Angeles:${day(6)}T000000`),
      event('Reminder', `DTSTART;TZID=America/Los_Angeles:${day(4)}T090000`),
    )],
  },
  japanese: {
    feeds: [calendar(
      allDay('燃えるゴミ', 0, 1, 'RRULE:FREQ=WEEKLY;BYDAY=MO,TH'),
      timed('歯医者の予約', 1, '1430', '1515'),
      timed('ピアノのレッスン', 2, '1600', '1700', 'RRULE:FREQ=WEEKLY'),
      allDay('春分の日', 18),
      timed('保護者会(体育館に集合してください)', 4, '1000', '1200'),
      timed('Zoom 打ち合わせ', 4, '1300', '1400'),
    )],
    fields: { locale: 'ja_JP.UTF-8', date_format: '%Y-%m-%d (%a)', title: '予定表' },
  },
  markup_in_titles: {
    feeds: [calendar(
      timed('<b>Bold</b> & "quoted" <script>document.body.innerHTML=""</script>', 0, '1000', '1100'),
      timed('{{ trmnl.user.name }} {% if %}', 0, '1200', '1300'),
      timed('Lunch\\, then coffee\\; maybe\\ncake', 1, '1200', '1300'),
      timed('🎂 Zoë’s birthday — café', 2, '1500', '1700'),
    )],
  },
  two_calendars: {
    feeds: [calendar(...household), calendar(timed('Standup', 0, '0930', '0945', 'RRULE:FREQ=DAILY'))],
  },
  one_calendar_down: { feeds: [calendar(...household), { status: 404 }] },
  calendar_down: { feeds: [{ status: 500 }] },
  not_a_calendar: { feeds: ['<!DOCTYPE html><title>Sign in</title>'] },
  // About 1 MB, mostly history, like a family calendar after ten years.
  large: {
    feeds: [calendar(...household, ...Array.from({ length: 2000 }, (_, i) => (
      timed(`Past event ${i}`, -1 - i, '0900', '1000', `DESCRIPTION:${'Notes nobody reads. '.repeat(18)}`))))],
  },
  small_text: { feeds: [calendar(...household)], fields: { text_size: 'small' } },
  large_text: { feeds: [calendar(...household)], fields: { text_size: 'large' } },
  japanese_small: {},
  normal_spacing: { feeds: [calendar(...household)], fields: { spacing: 'normal' } },
  relaxed_spacing: { feeds: [calendar(...household)], fields: { spacing: 'relaxed' } },
  one_line: {},
  four_lines: {},
  twelve_hour: {
    feeds: [calendar(...household)],
    fields: { time_format: '%-I:%M %p', date_format: '%A, %B %-d', columns: '3' },
  },
};
scenarios.japanese_small = { ...scenarios.japanese, fields: { ...scenarios.japanese.fields, text_size: 'small' } };
scenarios.one_line = { ...scenarios.long_titles, fields: { ...scenarios.long_titles.fields, max_lines: '1' } };
scenarios.four_lines = { ...scenarios.long_titles, fields: { ...scenarios.long_titles.fields, max_lines: '4' } };
