import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { fetchFeeds } from '../core/fetch.js';
import { buildModel, fitTo, jsonSize } from '../core/model.js';
import { settingsFromEnv } from '../core/settings.js';

const FETCH_TIMEOUT = 15000;
const WEBHOOK_BYTES = { free: 5000, plus: 10000 };

/** Refuses to start on settings that are missing or still as in .env.sample. */
function requireSettings(env, ...names) {
  for (const name of names) {
    if (!env[name] || env[name].includes('REPLACE_ME')) throw new Error(`${name} is not set`);
  }
  if (env.TRMNL_TZ?.includes('REPLACE_ME')) throw new Error('TRMNL_TZ is not set');
}

export async function currentModel(env) {
  const settings = settingsFromEnv(env);
  return buildModel(await fetchFeeds(settings.urls, FETCH_TIMEOUT), settings);
}

function authorized(header, key) {
  const digest = (text) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(header ?? ''), digest(`Bearer ${key}`));
}

/** GET /calendar for TRMNL's Polling strategy. */
export function calendarServer(env) {
  requireSettings(env, 'AUTH_KEY', 'TRMNL_ICS_URL');
  let lastGood = null;
  return createServer(async (request, response) => {
    const send = (status, body) => {
      response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(body));
    };
    if (request.method !== 'GET' || request.url.split('?')[0] !== '/calendar') return send(404, { error: 'Not found' });
    if (!authorized(request.headers.authorization, env.AUTH_KEY)) return send(401, { error: 'Unauthorized' });
    try {
      const model = await currentModel(env);
      if (!model.failed) lastGood = model;
      return send(200, model.failed && lastGood ? { ...lastGood, notice: model.notice } : model);
    } catch (error) {
      console.error(error.message);
      return send(500, { error: 'Could not build the calendar' });
    }
  });
}

/** Posts to TRMNL's Webhook strategy, dropping the furthest events to fit the plan's limit. */
export async function postWebhook(env, { dryRun = false } = {}) {
  requireSettings(env, 'TRMNL_ICS_URL', ...(dryRun ? [] : ['TRMNL_WEBHOOK_URL']));
  const full = await currentModel(env);
  // Nothing is posted, so TRMNL keeps showing the last good data.
  if (full.failed) throw new Error(full.notice);

  const limit = env.TRMNL_PLUS === 'true' ? WEBHOOK_BYTES.plus : WEBHOOK_BYTES.free;
  const { model, dropped } = fitTo(limit, full);
  const result = { bytes: jsonSize(model), limit, dropped, model };
  if (dryRun) return result;

  const response = await fetch(env.TRMNL_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ merge_variables: model }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT),
  });
  if (!response.ok) throw new Error(`TRMNL answered HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return result;
}

async function main([mode, flag]) {
  if (mode === 'server') {
    const port = Number(process.env.PORT) || 5000;
    calendarServer(process.env).listen(port, () => console.log(`Listening on :${port}`));
  } else if (mode === 'webhook') {
    const { model, ...summary } = await postWebhook(process.env, { dryRun: flag === '--dry-run' });
    if (flag === '--dry-run') console.log(JSON.stringify(model, null, 2));
    console.error(`${summary.bytes} of ${summary.limit} bytes, ${summary.dropped} later events left out`);
  } else {
    throw new Error('Usage: node server/index.js server | webhook [--dry-run]');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
