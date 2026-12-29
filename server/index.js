import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { fetchFeeds } from '../core/fetch.js';
import { buildModel, fitTo, jsonSize } from '../core/model.js';
import { settingsFromEnv } from '../core/settings.js';

const FETCH_TIMEOUT = 15000;
const PLUS_BYTES = 10000; // the most any plan may post
const RECHECK_DAYS = 7;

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

/** The limit in bytes that a refusal for size names ("... should be less than 5kb"), else undefined. */
function limitFrom(status, answer) {
  const kilobytes = status === 422 && /too large|large payload/i.test(answer) && /less than (\d+) ?kb/i.exec(answer);
  return kilobytes ? kilobytes[1] * 1000 : undefined;
}

/** The limit an earlier run found and stored with the calendar, unless it is due for a new check. */
async function rememberedLimit(url, today) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT) });
    const { limit, limit_day: day } = (await response.json()).merge_variables;
    return limit > 0 && limit < PLUS_BYTES && today >= day && today - day < RECHECK_DAYS ? { limit, limit_day: day } : undefined;
  } catch {
    return undefined; // Not known, so it is found again.
  }
}

/**
 * Posts to TRMNL's Webhook strategy, dropping the furthest events to fit the plan's limit.
 * TRMNL tells the limit only when it refuses a post, so the first try is for TRMNL+. A
 * refusal leaves the old screen but logs an error on the plugin, so the limit it names is
 * stored in the data and tried first for a week, after which the account may have TRMNL+.
 */
export async function postWebhook(env, { dryRun = false } = {}) {
  requireSettings(env, 'TRMNL_ICS_URL', ...(dryRun ? [] : ['TRMNL_WEBHOOK_URL']));
  const full = await currentModel(env);
  // Nothing is posted, so TRMNL keeps showing the last good data.
  if (full.failed) throw new Error(full.notice);

  const today = Math.floor(Date.now() / 86400000);
  let known = dryRun ? undefined : await rememberedLimit(env.TRMNL_WEBHOOK_URL, today);
  for (;;) {
    const limit = known?.limit ?? PLUS_BYTES;
    const { model, dropped } = fitTo(limit, { ...full, ...known });
    const result = { bytes: jsonSize(model), limit, dropped, model };
    if (dryRun) return result;

    const response = await fetch(env.TRMNL_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ merge_variables: model }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
    });
    if (response.ok) return result;
    const answer = await response.text();
    const allowed = limitFrom(response.status, answer);
    // Only ever downward, so this ends.
    if (!allowed || allowed >= limit) throw new Error(`TRMNL answered HTTP ${response.status}: ${answer.slice(0, 300)}`);
    known = { limit: allowed, limit_day: today };
  }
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
