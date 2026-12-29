// Puts the results under report/ on one page that needs no other file, screenshots included:
//   report/test-report.html
//   report/results.json      the counts, for the comment on a pull request
// It reads <group>/report.json for the screenshots and unit-<node>.log for the unit tests,
// and lint.log.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const strip = (text) => text.replace(/\x1b\[[0-9;]*m/g, '');
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

const logs = existsSync('report') ? readdirSync('report').filter((file) => file.endsWith('.log')).map((file) => file.slice(0, -4)).sort() : [];
if (logs.length === 0) throw new Error('Nothing in report/ yet: run "make screenshots" first');

// total is null when a suite did not get to its end.
const unit = logs.filter((name) => name.startsWith('unit-')).map((name) => {
  const log = strip(read(`report/${name}.log`));
  const count = (word) => log.match(new RegExp(`^(?:#|ℹ) ${word} (\\d+)$`, 'm'))?.[1];
  const total = count('tests');
  return { name: `Unit tests, Node ${name.slice(5)}`, total: total ? Number(total) : null, failed: Number(count('fail') ?? 0), log };
});
const lint = logs.filter((name) => name === 'lint').map((name) => {
  const log = strip(read(`report/${name}.log`));
  const results = [...log.matchAll(/^(not )?ok \w+$/gm)];
  return { name: 'TRMNL guidelines', total: /^lint finished$/m.test(log) ? results.length : null, failed: results.filter(([, not]) => not).length, log };
});
const drawn = logs.filter((name) => name !== 'lint' && !name.startsWith('unit-')).map((name) => {
  const log = strip(read(`report/${name}.log`));
  const finished = /^\d+ examples?, \d+ failures?/m.test(log) && existsSync(`report/${name}/report.json`);
  const examples = finished ? JSON.parse(read(`report/${name}/report.json`)).examples : [];
  return { name: `Screenshots: ${name}`, id: name, total: finished ? examples.length : null, failed: examples.filter(({ status }) => status === 'failed').length, examples, log };
});

let screenshots = 0;
const picture = (group, { image, label, width, height }) => {
  const file = `report/${group}/${image}`;
  if (!image || !existsSync(file)) return '';
  screenshots += 1;
  return `<img loading="lazy" width="${Number(width)}" height="${Number(height)}" alt="${escape(label)}" title="${escape(label)}" src="data:image/png;base64,${readFileSync(file, 'base64')}">`;
};
const sections = drawn.map(({ name, id, examples, total, log }) => `<h2 id="${escape(id)}">${escape(name)}</h2>
${total === null ? `<p class="bad">Did not finish.</p><pre>${escape(log.slice(-4000))}</pre>` : ''}<div class="screens">
${examples.map((example) => `<figure><figcaption${example.status === 'failed' ? ' class="bad"' : ''}>${escape(example.description.replace(/^Calendar /, ''))}${example.status === 'failed' ? ': failed' : ''}</figcaption>
${example.message ? `<pre>${escape(strip(example.message))}</pre>` : ''}${(example.screens ?? []).map((screen) => picture(id, screen)).join('\n')}</figure>`).join('\n')}
</div>`).join('\n');

const texts = [...lint, ...unit];
const suites = [...texts, ...drawn];
const outcome = ({ total, failed }) => (total === null ? 'did not finish' : failed ? `${failed} of ${total} failed` : `${total} passed`);
const good = ({ total, failed }) => total !== null && failed === 0;
const failedTexts = texts.filter((suite) => !good(suite)).map(({ name, log }) => `<h2>${escape(name)}</h2><pre>${escape(log.slice(-8000))}</pre>`).join('\n');

writeFileSync('report/test-report.html', `<!DOCTYPE html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>trmnl-calendar test report</title>
<style>
body { font: 16px/1.5 system-ui, sans-serif; margin: 2rem; background: #eee; color: #111; }
td { padding: 0 2rem 0 0; } .bad { color: #b00020; font-weight: bold; } pre { overflow: auto; background: #fff; padding: 1rem; }
.screens { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 30rem), 1fr)); gap: 1.5rem; }
figure { margin: 0; min-width: 0; } img { display: block; max-width: 100%; height: auto; margin-bottom: .5rem; box-shadow: 0 0 0 1px #999; }
</style>
<h1>Test report</h1>
<table>${suites.map((suite) => `<tr><td>${suite.id ? `<a href="#${escape(suite.id)}">${escape(suite.name)}</a>` : escape(suite.name)}</td><td${good(suite) ? '' : ' class="bad"'}>${outcome(suite)}</td></tr>`).join('\n')}</table>
${failedTexts}
${sections}
</html>
`);
writeFileSync('report/results.json', `${JSON.stringify({ screenshots, suites: suites.map(({ name, total, failed }) => ({ name, total, failed })) }, null, 2)}\n`);
for (const suite of suites) console.log(`${good(suite) ? 'ok    ' : 'FAILED'} ${suite.name}: ${outcome(suite)}`);
console.log(`report/test-report.html: ${screenshots} screenshots, ${(readFileSync('report/test-report.html').length / 1e6).toFixed(1)} MB`);
