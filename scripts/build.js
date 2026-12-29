// Bundles core/ into src/transform.js, then lays out one trmnlp project per
// strategy under dist/ and writes the generated calendars the tests read.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { BUNDLED_LOCALES, readNames } from '../core/names.js';
import { scenarios } from '../test/scenarios.js';

const MAX_FILE = 100000; // TRMNL refuses larger plugin files
const { version } = JSON.parse(readFileSync('node_modules/ical.js/package.json', 'utf8'));

await build({
  entryPoints: ['core/transform.js'],
  outfile: 'src/transform.js',
  bundle: true,
  minify: true,
  target: 'node20', // TRMNL documents 20, though it ran 26 in December 2026
  format: 'iife',
  globalName: 'calendarPlugin',
  charset: 'utf8',
  legalComments: 'none',
  define: { BUNDLED_NAMES: JSON.stringify(Object.fromEntries(BUNDLED_LOCALES.map((locale) => [locale, readNames(locale)]))) },
  banner: {
    js: `// Generated from core/ by "make build". Contains, under their own licenses:
// ical.js ${version}, MPL-2.0 (https://mozilla.org/MPL/2.0/), source: https://github.com/kewisch/ical.js/tree/v${version}
// Names from Unicode CLDR, Copyright Unicode, Inc., Unicode-3.0 (https://www.unicode.org/license.txt)`,
  },
  footer: { js: 'function run(input) { return calendarPlugin.run(input); }' },
});
const size = readFileSync('src/transform.js').length;
if (size > MAX_FILE) throw new Error(`src/transform.js is ${size} bytes; TRMNL's limit is ${MAX_FILE}`);
console.log(`src/transform.js: ${size} bytes`);

// Files are written over the last build's; nothing is deleted.
const views = ['full', 'half_horizontal', 'half_vertical', 'quadrant', 'shared'].map((name) => `${name}.liquid`);

for (const [strategy, files] of Object.entries({
  serverless: ['src/settings.yml', 'src/transform.js'],
  polling: ['plugins/polling/settings.yml'],
  webhook: ['plugins/webhook/settings.yml'],
})) {
  const out = `dist/${strategy}/src`;
  mkdirSync(out, { recursive: true });
  for (const view of views) cpSync(`src/${view}`, `${out}/${view}`);
  for (const file of files) cpSync(file, `${out}/${file.split('/').pop()}`);
  writeFileSync(`dist/${strategy}/.trmnlp.yml`, '---\ntime_zone: America/Los_Angeles\n');
}

mkdirSync('dist/fixtures', { recursive: true });
for (const [name, { feeds, ...scenario }] of Object.entries(scenarios)) {
  writeFileSync(`dist/fixtures/${name}.json`, JSON.stringify({ ...scenario, feeds }));
}
console.log(`${Object.keys(scenarios).length} test calendars in dist/fixtures`);
