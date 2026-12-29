// Bundles core/ into src/transform.js, then lays out one trmnlp project per
// strategy under dist/ and writes the generated calendars the tests read.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { BUNDLED_LOCALES, readNames } from '../core/names.js';
import { scenarios } from '../test/scenarios.js';

const MAX_FILE = 100000; // TRMNL refuses larger plugin files

await build({
  entryPoints: ['core/transform.js'],
  outfile: 'src/transform.js',
  bundle: true,
  minify: true,
  target: 'node20',
  format: 'iife',
  globalName: 'calendarPlugin',
  charset: 'utf8',
  legalComments: 'none',
  define: { BUNDLED_NAMES: JSON.stringify(Object.fromEntries(BUNDLED_LOCALES.map((locale) => [locale, readNames(locale)]))) },
  banner: { js: '// Generated from core/ by "npm run build". Bundles ical.js (MPL-2.0, https://github.com/kewisch/ical.js).' },
  footer: { js: 'function run(input) { return calendarPlugin.run(input); }' },
});
const size = readFileSync('src/transform.js').length;
if (size > MAX_FILE) throw new Error(`src/transform.js is ${size} bytes; TRMNL's limit is ${MAX_FILE}`);
console.log(`src/transform.js: ${size} bytes`);

// Files are written over the last build's; nothing is deleted.
const views = ['full', 'half_horizontal', 'half_vertical', 'quadrant', 'shared'].map((name) => `${name}.liquid`);
// Your own plugins' ids and names, to update them instead of making new ones.
let dev = {};
try {
  dev = Object.fromEntries([...readFileSync('.env.dev', 'utf8').matchAll(/^TRMNL_((?:ID|NAME)_\w+)=(.+)$/gm)].map(([, k, v]) => [k, v]));
} catch { /* optional */ }
for (const [key, value] of Object.entries(dev)) {
  if (value.includes('REPLACE_ME')) throw new Error(`Set TRMNL_${key} in .env.dev, or delete its line`);
}

for (const [strategy, files] of Object.entries({
  serverless: ['src/settings.yml', 'src/transform.js'],
  polling: ['plugins/polling/settings.yml'],
  webhook: ['plugins/webhook/settings.yml'],
})) {
  const out = `dist/${strategy}/src`;
  mkdirSync(out, { recursive: true });
  for (const view of views) cpSync(`src/${view}`, `${out}/${view}`);
  for (const file of files) cpSync(file, `${out}/${file.split('/').pop()}`);
  const id = dev[`ID_${strategy.toUpperCase()}`];
  const name = dev[`NAME_${strategy.toUpperCase()}`];
  let settings = readFileSync(`${out}/settings.yml`, 'utf8');
  if (name) settings = settings.replace(/^name: .*$/m, () => `name: ${name}`);
  if (id) settings += `id: ${id}\n`;
  writeFileSync(`${out}/settings.yml`, settings);
  writeFileSync(`dist/${strategy}/.trmnlp.yml`, '---\ntime_zone: America/Los_Angeles\n');
}

mkdirSync('dist/fixtures', { recursive: true });
for (const [name, { feeds, ...scenario }] of Object.entries(scenarios)) {
  writeFileSync(`dist/fixtures/${name}.json`, JSON.stringify({ ...scenario, feeds }));
}
console.log(`${Object.keys(scenarios).length} test calendars in dist/fixtures`);
