import { expect, test } from 'bun:test';
import { ghGitHub } from './factory-gh';
import type { CommandResult, Runner } from './factory-shell';

type Script = (args: readonly string[], input?: string) => CommandResult;

function scripted(script: Script) {
  const calls: string[] = [];
  const run: Runner = async (command, args, options) => {
    calls.push([command, ...args].join(' '));
    return script(args, options?.input);
  };
  return { gh: ghGitHub(run), calls };
}

const ok = (stdout: string): CommandResult => ({
  status: 0,
  stdout,
  stderr: '',
});

const fail = (stderr: string): CommandResult => ({
  status: 1,
  stdout: '',
  stderr,
});

const restIssue = (number: number, extra: Record<string, unknown> = {}) => ({
  number,
  title: `t${String(number)}`,
  body: null,
  labels: [{ name: 'agent-ready' }],
  user: { login: 'owner' },
  created_at: '2026-12-01T00:00:00Z',
  state: 'open',
  ...extra,
});

test('lists open issues through paginated JSON lines and drops pull requests', async () => {
  const { gh, calls } = scripted(() =>
    ok(
      [
        JSON.stringify(restIssue(1)),
        JSON.stringify(restIssue(2, { pull_request: {} })),
      ].join('\n')
    )
  );
  const issues = await gh.openIssues();
  expect(issues.map((issue) => issue.number)).toEqual([1]);
  expect(issues[0]?.body).toBe('');
  expect(calls[0]).toBe(
    'gh api repos/{owner}/{repo}/issues?per_page=100&state=open --paginate --jq .[] | tojson'
  );
});

test('reports a lost ref race as exists rather than an error', async () => {
  const { gh } = scripted(() =>
    fail('gh: Reference already exists (HTTP 422)')
  );
  expect(await gh.createBranch('factory/issue-1', 'abc')).toBe('exists');
});

test('creates a ref with the full ref name and the given sha', async () => {
  const inputs: string[] = [];
  const { gh } = scripted((_args, input) => {
    inputs.push(input ?? '');
    return ok('{}');
  });
  expect(await gh.createBranch('factory/issue-1', 'abc')).toBe('created');
  expect(JSON.parse(inputs[0] ?? '')).toEqual({
    ref: 'refs/heads/factory/issue-1',
    sha: 'abc',
  });
});

test('propagates any other ref failure', async () => {
  const { gh } = scripted(() => fail('HTTP 403 forbidden'));
  expect(gh.createBranch('factory/issue-1', 'abc')).rejects.toThrow(/403/);
});

test('ignores removing a label or branch that is already gone', async () => {
  const { gh } = scripted(() => fail('gh: Not Found (HTTP 404)'));
  await gh.removeLabel(1, 'claimed');
  await gh.deleteBranch('factory/issue-1');
  expect(await gh.branchHead('factory/issue-1')).toBeUndefined();
  expect(await gh.comment(5)).toBeUndefined();
});

test('normalizes pull request checks, keeping the latest run of each check', async () => {
  const { gh } = scripted(() =>
    ok(
      JSON.stringify([
        {
          number: 7,
          title: 'fix',
          body: 'Fixes #3',
          headRefName: 'factory/issue-3',
          headRefOid: 'h',
          labels: [{ name: 'agent-generated' }],
          author: { login: 'owner' },
          isDraft: false,
          state: 'OPEN',
          mergeStateStatus: 'BLOCKED',
          autoMergeRequest: { enabledAt: 'x' },
          statusCheckRollup: [
            {
              name: 'verify:end',
              status: 'COMPLETED',
              conclusion: 'SUCCESS',
              detailsUrl: 'u1',
            },
            {
              name: 'verify:end',
              status: 'COMPLETED',
              conclusion: 'FAILURE',
              detailsUrl: 'u2',
            },
            {
              name: 'factory-scope',
              status: 'IN_PROGRESS',
              conclusion: null,
            },
            { context: 'legacy', state: 'ERROR', targetUrl: 'u3' },
          ],
        },
      ])
    )
  );
  const [pull] = await gh.openPulls();
  expect(pull?.autoMerge).toBe(true);
  expect(pull?.checks).toEqual([
    { name: 'verify:end', state: 'fail', url: 'u2' },
    { name: 'factory-scope', state: 'pending', url: '' },
    { name: 'legacy', state: 'fail', url: 'u3' },
  ]);
});

test('lists factory branches by prefix without the refs/heads/ part', async () => {
  const { gh } = scripted(() =>
    ok(
      JSON.stringify([
        { ref: 'refs/heads/factory/issue-4', object: { sha: 's' } },
      ])
    )
  );
  expect(await gh.branches('factory')).toEqual([
    { branch: 'factory/issue-4', sha: 's' },
  ]);
});

test('detects a merge queue from the branch rules', async () => {
  const { gh } = scripted(() =>
    ok(JSON.stringify([{ type: 'pull_request' }, { type: 'merge_queue' }]))
  );
  expect(await gh.mergeQueueEnabled('main')).toBe(true);
});

test('arms squash auto-merge, deleting the branch only without a queue', async () => {
  const { gh, calls } = scripted(() => ok(''));
  await gh.enableAutoMerge(7, true);
  await gh.enableAutoMerge(8, false);
  expect(calls).toEqual([
    'gh pr merge 7 --auto --squash --delete-branch',
    'gh pr merge 8 --auto --squash',
  ]);
});

test('reads the failed log of the run behind a check url', async () => {
  const { gh, calls } = scripted(() => ok('boom'));
  expect(
    await gh.failedLog('https://github.com/o/r/actions/runs/42/job/7')
  ).toBe('boom');
  expect(await gh.failedLog('https://example.test/status')).toBe('');
  expect(calls).toEqual(['gh run view 42 --log-failed']);
});

test('forwards draft when opening a pull request', async () => {
  const inputs: string[] = [];
  const { gh, calls } = scripted((_args, input) => {
    inputs.push(input ?? '');
    return ok(JSON.stringify({ number: 12 }));
  });
  expect(
    await gh.createPull({
      title: 'propose governance change',
      body: 'body',
      head: 'factory/issue-5',
      base: 'main',
      draft: true,
    })
  ).toBe(12);
  expect(calls[0]).toBe('gh api -X POST repos/{owner}/{repo}/pulls --input -');
  expect(JSON.parse(inputs[0] ?? '')).toMatchObject({ draft: true });
});

test('disables auto-merge and ignores missing auto-merge errors', async () => {
  const { gh, calls } = scripted((args) =>
    args.includes('99')
      ? fail('Pull request has no auto-merge enabled')
      : ok('')
  );
  await gh.disableAutoMerge(7);
  await gh.disableAutoMerge(99);
  expect(calls).toEqual([
    'gh pr merge 7 --disable-auto',
    'gh pr merge 99 --disable-auto',
  ]);
});

test('reads pull files, diff, reviews and submits reviews', async () => {
  const inputs: string[] = [];
  const { gh, calls } = scripted((args, input) => {
    if (args[1]?.includes('/files'))
      return ok(
        [
          JSON.stringify({ filename: 'b.ts', previous_filename: 'a.ts' }),
          JSON.stringify({ filename: 'b.ts', previous_filename: null }),
        ].join('\n')
      );
    if (args[1] === 'diff') return ok('diff --git a/b.ts b/b.ts');
    if (args[1]?.includes('/reviews') && !args.includes('-X'))
      return ok(
        JSON.stringify({
          state: 'APPROVED',
          commit_id: 'sha-1',
          user: { login: 'reviewer-codex' },
          body: 'Factory-Reviewer-Platform: paradev',
        })
      );
    inputs.push(input ?? '');
    return ok('{}');
  });
  expect(await gh.pullFiles(12)).toEqual(['a.ts', 'b.ts']);
  expect(await gh.pullDiff(12)).toBe('diff --git a/b.ts b/b.ts');
  expect(await gh.pullReviews(12)).toEqual([
    {
      state: 'APPROVED',
      commitId: 'sha-1',
      author: 'reviewer-codex',
      body: 'Factory-Reviewer-Platform: paradev',
    },
  ]);
  await gh.submitReview(12, {
    commitId: 'sha-1',
    event: 'APPROVE',
    body: 'Verified\n\nFactory-Reviewer-Platform: paradev',
  });
  expect(calls.at(-1)).toBe(
    'gh api -X POST repos/{owner}/{repo}/pulls/12/reviews --input -'
  );
  expect(JSON.parse(inputs[0] ?? '')).toEqual({
    commit_id: 'sha-1',
    event: 'APPROVE',
    body: 'Verified\n\nFactory-Reviewer-Platform: paradev',
  });
});
