import assert from 'node:assert/strict';
import test from 'node:test';
import { buildModel, fitTo, jsonSize } from '../core/model.js';
import { settingsFromEnv, settingsFromTrmnl } from '../core/settings.js';
import { strftime, toLocale } from '../core/strftime.js';
import { NOW, scenarios } from './scenarios.js';

const build = (name, env = {}) => buildModel(
  scenarios[name].feeds.map((feed) => (typeof feed === 'string' ? { text: feed } : { error: `HTTP ${feed.status}` })),
  settingsFromEnv({ TRMNL_TZ: 'America/Los_Angeles', ...env }), Date.parse(NOW),
);

test('the JSON keeps the shape the old template reads', () => {
  const model = build('one_event', { TRMNL_TITLE: 'Home', TRMNL_DATE_FORMAT: '%Y-%m-%d (%a)', TRMNL_UPDATED_AT_FORMAT: '%F %R' });
  assert.deepEqual(model, {
    title: 'Home', updated_at: '2026-03-02 09:00', columns: 5, text_size: 'medium', spacing: 'compact', max_lines: 2,
    calendar: [{ date: '2026-03-03 (Tue)', events: [{ summary: 'Dentist', start: '14:30', end: '15:15' }] }],
  });
});

test('one failed calendar leaves the others and a notice', () => {
  const model = build('one_calendar_down');
  assert.equal(model.notice, 'Calendar 2: HTTP 404');
  assert.equal(model.failed, undefined);
  assert.ok(model.calendar.length > 0);
});

test('only failed calendars is a failure', () => {
  assert.equal(build('calendar_down').failed, true);
  assert.equal(build('not_a_calendar').notice, 'Calendar: not an ICS calendar');
});

test('an unknown time zone is named', () => {
  assert.throws(() => build('empty', { TRMNL_TZ: 'Mars/Olympus' }), /Mars\/Olympus/);
});

test('fitTo keeps the nearest events within the limit', () => {
  const full = build('busy');
  const count = ({ calendar }) => calendar.flatMap((day) => day.events).length;
  for (const limit of [500, 5000, 10000]) {
    const { model, dropped } = fitTo(limit, full);
    assert.ok(jsonSize(model) <= limit, `${jsonSize(model)} > ${limit}`);
    assert.equal(count(model) + dropped, count(full));
    assert.equal(model.omitted, dropped || undefined);
    assert.ok(dropped === 0 || limit - jsonSize(model) < 120, 'room was wasted');
    assert.deepEqual(model.calendar[0].events[0], full.calendar[0].events[0]);
  }
  assert.deepEqual(fitTo(100000, full), { model: full, dropped: 0 });
});

test('size counts bytes, not characters', () => {
  assert.equal(jsonSize('予定'), 8);
  assert.equal(jsonSize('a&b'), 10);
});

test('strftime', () => {
  const wall = Date.UTC(2026, 2, 2, 15, 4, 5);
  assert.equal(strftime('%Y-%m-%d %H:%M:%S %y %j %%', wall, 'en-US'), '2026-03-02 15:04:05 26 061 %');
  assert.equal(strftime('%A %B %-d %-I:%M %p', wall, 'en-US'), 'Monday March 2 3:04 PM');
  assert.equal(strftime('%Y-%m-%d (%a)', wall, 'ja-JP'), '2026-03-02 (月)');
  assert.equal(strftime('%-H %-S %Q', Date.UTC(2026, 0, 1), 'en-US'), '0 0 %Q');
});

test('dates and times as each language writes them', () => {
  const wall = Date.UTC(2026, 2, 4, 15, 4);
  assert.equal(strftime('%Y-%m-%d (%a) %x %X', wall, 'ja-JP'), '2026-03-04 (水) 2026/03/04 15:04');
  assert.equal(strftime('%b%-d日', wall, 'ja'), '3月4日');
  assert.equal(strftime('%A, %-d. %B', wall, 'de'), 'Mittwoch, 4. März');
  assert.equal(strftime('%x', wall, 'en-GB'), '04/03/2026');
  assert.equal(strftime('%x', wall, 'zh-Hant-TW'), '2026/3/4');
  assert.equal(strftime('%x %X', wall, 'en-US'), '3/4/26 3:04 PM');
});

test('choices fall back to their default and max lines stays in range', () => {
  const read = (fields) => settingsFromTrmnl({ plugin_settings: { custom_fields_values: fields } });
  assert.deepEqual([read({}).spacing, read({}).maxLines], ['compact', 2]);
  assert.deepEqual([read({ spacing: 'Relaxed', max_lines: '3' }).spacing, read({ max_lines: '3' }).maxLines], ['relaxed', 3]);
  assert.deepEqual([read({ spacing: 'huge' }).spacing, read({ max_lines: '0' }).maxLines, read({ max_lines: '99' }).maxLines], ['compact', 1, 5]);
  assert.deepEqual([settingsFromEnv({ TRMNL_SPACING: 'normal' }).spacing, settingsFromEnv({ TRMNL_MAX_LINES: '4' }).maxLines], ['normal', 4]);
});

test('settings from the old .env and from the form fields', () => {
  assert.equal(toLocale('ja_JP.UTF-8'), 'ja-JP');
  assert.equal(toLocale('C.UTF-8'), 'en-US');
  assert.deepEqual(settingsFromEnv({ TRMNL_ICS_URL: 'https://a/1.ics, webcal://b/2.ics' }).urls, ['https://a/1.ics', 'https://b/2.ics']);
  const settings = settingsFromTrmnl({
    user: { locale: 'de', time_zone_iana: 'Europe/Berlin' },
    plugin_settings: { instance_name: 'Family', custom_fields_values: { ics_url: 'https://a/1.ics\nhttps://b/2.ics', days: '', columns: '99' } },
  });
  assert.deepEqual([settings.urls.length, settings.days, settings.columns, settings.title, settings.timezone, settings.locale],
    [2, 90, 8, 'Family', 'Europe/Berlin', 'de']);
});
