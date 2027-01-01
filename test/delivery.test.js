// The three ways to TRMNL, against real local HTTP servers.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import vm from 'node:vm';
import { jsonSize } from '../core/model.js';
import { calendarServer, postWebhook } from '../server/index.js';
import { calendar } from './scenarios.js';

const today = new Date().toISOString().slice(0, 10).replaceAll('-', '');
const daily = (n) => calendar(...Array.from({ length: n }, (_, i) => (
  `BEGIN:VEVENT\r\nUID:${i}\r\nSUMMARY:予定 ${i}\r\nDTSTART;VALUE=DATE:${today}\r\nRRULE:FREQ=DAILY\r\nEND:VEVENT`)));

let host;
let base;
let healthy = true;
let hookStatus = 200;
let hookKilobytes = 10;
let stored;
const posted = [];

before(async () => {
  host = createServer(async (request, response) => {
    if (request.method === 'POST') {
      let body = '';
      for await (const chunk of request) body += chunk;
      const sent = JSON.parse(body);
      posted.push(sent);
      const bytes = jsonSize(sent.merge_variables);
      if (bytes > hookKilobytes * 1000) { // as TRMNL words it
        response.writeHead(422).end(JSON.stringify({ message: `[PluginSetting ID: 1] Large payload received (${bytes} bytes), should be less than ${hookKilobytes}kb. Subscribe to TRMNL+ for higher limit.` }));
      } else {
        if (hookStatus === 200) stored = sent.merge_variables;
        response.writeHead(hookStatus).end('{}');
      }
    } else if (request.url === '/hook') {
      response.end(JSON.stringify({ status: 200, merge_variables: stored }));
    } else if (request.url === '/slow.ics') { /* never answers */ } else {
      response.writeHead(healthy ? 200 : 503, { 'content-type': 'text/calendar' }).end(daily(request.url === '/big.ics' ? 20 : 1));
    }
  }).listen(0, '127.0.0.1');
  await once(host, 'listening');
  base = `http://127.0.0.1:${host.address().port}`;
});
after(() => { host.closeAllConnections(); host.close(); });

const bundle = (intl = Intl) => vm.runInNewContext(`${readFileSync('src/transform.js', 'utf8')}; run`, { fetch, AbortSignal, Intl: intl, TextEncoder, URL, console });
const input = (icsUrl, extra = {}) => ({
  trmnl: { user: { time_zone_iana: 'UTC', locale: 'en' }, plugin_settings: { instance_name: 'Cal', custom_fields_values: { ics_url: icsUrl, days: '5' } }, ...extra },
});
const plain = (value) => JSON.parse(JSON.stringify(value));

test('serverless: the bundled transform fetches and builds the calendar', async () => {
  const model = plain(await bundle()(input(`${base}/one.ics`)));
  assert.equal(model.calendar.length, 5);
  assert.equal(model.title, 'Cal');
});

test('serverless: knows other languages on a Node with English only, as TRMNL\'s', async () => {
  const { DateTimeFormat } = Intl;
  const englishOnly = Object.create(Intl, { DateTimeFormat: { value: function English(locale, options) { return new DateTimeFormat('en-US', options); } } });
  const ask = input(`${base}/one.ics`);
  Object.assign(ask.trmnl.plugin_settings.custom_fields_values, { locale: 'ja-JP', date_format: '%a' });
  const { calendar: days } = plain(await bundle(englishOnly)(ask));
  assert.ok(days.every(({ date }) => '日月火水木金土'.includes(date)), JSON.stringify(days.map(({ date }) => date)));
});

test('settings left as in .env.sample are refused', async () => {
  const env = Object.fromEntries([...readFileSync('.env.sample', 'utf8').matchAll(/^(\w+)=(.*)$/gm)].map(([, name, value]) => [name, value]));
  assert.throws(() => calendarServer(env), /AUTH_KEY is not set/);
  assert.throws(() => calendarServer({ ...env, AUTH_KEY: 'k' }), /TRMNL_ICS_URL is not set/);
  assert.throws(() => calendarServer({ ...env, AUTH_KEY: 'k', TRMNL_ICS_URL: `${base}/one.ics` }), /TRMNL_TZ is not set/);
  await assert.rejects(postWebhook({ ...env, TRMNL_ICS_URL: `${base}/one.ics` }), /TRMNL_WEBHOOK_URL is not set/);
});

test('serverless: says what is missing, and never shows the url', async () => {
  assert.match((await bundle()(input(''))).notice, /ICS URL/);
  assert.match((await bundle()({})).notice, /ICS URL/);
  const model = plain(await bundle()(input('http://127.0.0.1:1/private-secret.ics')));
  assert.equal(model.failed, true);
  assert.doesNotMatch(JSON.stringify(model), /secret|127/);
});

test('serverless: keeps the last good calendar while the host is down', async () => {
  healthy = false;
  const previous = { title: 'Cal', calendar: [{ date: 'x', events: [{ summary: 'Kept' }] }] };
  const model = plain(await bundle()(input(`${base}/one.ics`, { previous_merge_variables: previous })));
  healthy = true;
  assert.deepEqual(model.calendar, previous.calendar);
  assert.equal(model.notice, 'Calendar: HTTP 503');
});

test('serverless: gives up on a slow host before TRMNL\'s 5 seconds', async () => {
  const begun = Date.now();
  const model = await bundle()(input(`${base}/slow.ics`));
  assert.equal(model.notice, 'Calendar: timed out');
  assert.ok(Date.now() - begun < 4500);
});

test('polling: needs the key, serves the calendar, survives an outage', async () => {
  assert.throws(() => calendarServer({}), /AUTH_KEY/);
  const server = calendarServer({ AUTH_KEY: 'k', TRMNL_ICS_URL: `${base}/one.ics`, TRMNL_TZ: 'UTC', TRMNL_DAYS: '5' }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const get = (path, key) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers: key ? { authorization: `Bearer ${key}` } : {} });
  try {
    assert.equal((await get('/calendar')).status, 401);
    assert.equal((await get('/calendar', 'wrong')).status, 401);
    assert.equal((await get('/other', 'k')).status, 404);
    const good = await (await get('/calendar', 'k')).json();
    assert.equal(good.calendar.length, 5);
    healthy = false;
    const kept = await (await get('/calendar', 'k')).json();
    healthy = true;
    assert.deepEqual(kept, { ...good, notice: 'Calendar: HTTP 503' });
  } finally {
    healthy = true;
    server.closeAllConnections();
    server.close();
  }
});

test('webhook: finds the plan\'s limit and fills it', async () => {
  const env = { TRMNL_WEBHOOK_URL: `${base}/hook`, TRMNL_ICS_URL: `${base}/big.ics`, TRMNL_TZ: 'UTC', TRMNL_DAYS: '30' };
  for (const [kilobytes, posts] of [[10, 1], [5, 2]]) {
    hookKilobytes = kilobytes;
    const { dropped, limit } = await postWebhook(env);
    const { merge_variables: model } = posted.at(-1);
    assert.equal(posted.splice(0).length, posts);
    assert.equal(limit, kilobytes * 1000);
    assert.ok(dropped > 0 && jsonSize(model) <= limit && jsonSize(model) > limit - 150);
  }
  // A small calendar goes out whole in one post on any plan.
  assert.equal((await postWebhook({ ...env, TRMNL_ICS_URL: `${base}/one.ics` })).dropped, 0);
  assert.equal(posted.splice(0).length, 1);
  // The limit found is used again without a refusal, then checked anew after a week.
  const posts = async () => { const { limit } = await postWebhook(env); return [posted.splice(0).length, limit]; };
  stored = undefined;
  hookKilobytes = 5;
  assert.deepEqual(await posts(), [2, 5000]);
  assert.deepEqual(await posts(), [1, 5000]);
  hookKilobytes = 10; // upgraded
  assert.deepEqual(await posts(), [1, 5000]);
  stored.limit_day -= 7;
  assert.deepEqual(await posts(), [1, 10000]);
  assert.equal(stored.limit, undefined);
  hookKilobytes = 5; // and back
  assert.deepEqual(await posts(), [2, 5000]);
  // A limit that never suits must not post forever.
  hookKilobytes = 0;
  await assert.rejects(postWebhook(env), /422/);
  assert.ok(posted.splice(0).length <= 2);
  stored = undefined;
  hookKilobytes = 10;
});

test('webhook: posts nothing on a dry run or when the calendar is down, and reports a refusal', async () => {
  const env = { TRMNL_WEBHOOK_URL: `${base}/hook`, TRMNL_ICS_URL: `${base}/one.ics`, TRMNL_TZ: 'UTC' };
  assert.ok((await postWebhook(env, { dryRun: true })).bytes > 0);
  healthy = false;
  await assert.rejects(postWebhook(env), /HTTP 503/);
  healthy = true;
  assert.equal(posted.length, 0);
  hookStatus = 422;
  posted.length = 0;
  await assert.rejects(postWebhook(env), /422/);
  assert.equal(posted.splice(0).length, 1, 'only a refusal for size is tried again');
  hookStatus = 200;
});
