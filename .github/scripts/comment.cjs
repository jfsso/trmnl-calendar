// The comment that .github/workflows/comment.yml keeps on a pull request.
const { readFileSync } = require('node:fs');

const MARKER = '<!-- trmnl-calendar-test-report -->';
// What decides the result: a pull request that changes any of these could pass whatever it does.
const DECIDES = /^(?:\.github\/|scripts\/|tests?\/|Makefile$|package(?:-lock)?\.json$)/;
const MAX_FILES = 3000; // GitHub lists no more than this

/** The counts, or none. A pull request can put anything in this file, so only plain names and numbers pass. */
function readResults(file) {
  const count = (value) => Number.isInteger(value) && value >= 0 && value < 1e6;
  try {
    const { screenshots, suites } = JSON.parse(readFileSync(file, 'utf8'));
    const valid = count(screenshots) && Array.isArray(suites) && suites.length <= 30 && suites.every(({ name, total, failed }) => (
      typeof name === 'string' && /^[A-Za-z0-9 ,:_-]{1,60}$/.test(name) && (total === null || count(total)) && count(failed)));
    return valid ? { screenshots, suites } : { screenshots: 0, suites: [] };
  } catch {
    return { screenshots: 0, suites: [] };
  }
}

function body({ run, reportUrl, screenshots, suites, changesTests }) {
  const passed = run.conclusion === 'success';
  const row = ({ name, total, failed }) => (total === null
    ? `| ❌ ${name} | did not finish | |`
    : `| ${failed ? '❌' : '✅'} ${name} | ${total - failed} | ${failed} |`);
  return [
    MARKER,
    `### ${passed ? '✅ All tests passed' : '❌ Tests failed'}`,
    '',
    ...(changesTests ? ['> [!WARNING]', '> This pull request changes the tests, the scripts or the workflows. Check those changes before trusting this result.', ''] : []),
    ...(suites.length > 0 ? ['| | Passed | Failed |', '|---|--:|--:|', ...suites.map(row), ''] : ['The run stopped before there were results.', '']),
    ...(reportUrl ? [`**[Report with all ${screenshots} screenshots](${reportUrl})** (needs a GitHub login, kept for 30 days)`, ''] : []),
    `For ${run.head_sha}, [run ${run.run_number}](${run.html_url})`,
  ].join('\n');
}

module.exports = async ({ github, context, core, file }) => {
  const run = context.payload.workflow_run;
  const { owner, repo } = context.repo;

  // GitHub does not name the pull request of a run from a fork, so it is found by its branch.
  const { data: pulls } = await github.rest.pulls.list({ owner, repo, state: 'open', head: `${run.head_repository.owner.login}:${run.head_branch}` });
  const matching = pulls.filter(({ head }) => head.sha === run.head_sha);
  if (matching.length === 0) return core.info('No open pull request is at this commit; a newer run will report.');

  const artifacts = await github.paginate(github.rest.actions.listWorkflowRunArtifacts, { owner, repo, run_id: run.id });
  const report = artifacts.find(({ name }) => name === 'test-report.html');
  const reportUrl = report && `${run.html_url}/artifacts/${report.id}`;

  for (const { number } of matching) {
    // Asked of GitHub, not of the run, which the pull request controls.
    const files = await github.paginate(github.rest.pulls.listFiles, { owner, repo, pull_number: number, per_page: 100 });
    const changesTests = files.length >= MAX_FILES || files.some((changed) => DECIDES.test(changed.filename) || DECIDES.test(changed.previous_filename ?? ''));
    const text = body({ run, reportUrl, changesTests, ...readResults(file) });
    const comments = await github.paginate(github.rest.issues.listComments, { owner, repo, issue_number: number });
    const mine = comments.find((comment) => comment.user?.login === 'github-actions[bot]' && comment.body?.startsWith(MARKER));
    if (mine) await github.rest.issues.updateComment({ owner, repo, comment_id: mine.id, body: text });
    else await github.rest.issues.createComment({ owner, repo, issue_number: number, body: text });
    core.info(`${mine ? 'Updated' : 'Added'} the comment on #${number}`);
  }
};
