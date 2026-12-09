import { expect, test } from 'bun:test';
import { commit, type FakeWorld, fakeDeps, fakeWorld } from './factory-fake';
import { addIssue, addPull, advance } from './factory-fake-state';
import type { FactoryPull } from './factory-github';
import { next } from './factory-next';
import { submit } from './factory-submit';

const FAILED_URL = 'https://github.com/o/r/actions/runs/9/job/1';

function failingPull(
  world: FakeWorld,
  change: Partial<FactoryPull> = {}
): FactoryPull {
  addIssue(world.state, {
    number: 40,
    title: 'bug',
    labels: ['agent-ready', 'bug'],
  });
  world.state.logs.set(FAILED_URL, 'error: expected 3 to be 4');
  return addPull(world.state, {
    number: 41,
    headRef: 'factory/issue-40',
    body: 'Fixes #40\n\nFactory-Worker: bob@desk',
    checks: [
      { name: 'verify:end', state: 'fail', url: FAILED_URL },
      { name: 'factory-scope', state: 'pass', url: '' },
    ],
    ...change,
  });
}

async function claimRepair(
  world: FakeWorld,
  login = 'alice',
  platform = 't3code'
) {
  const outcome = await next(fakeDeps(world, { login, platform }), 'worker');
  const cwd = String(outcome.data['worktreePath']);
  return { outcome, cwd, deps: fakeDeps(world, { login, platform, cwd }) };
}

test('a failing agent pull request is claimed for repair before any new issue', async () => {
  const world = fakeWorld();
  failingPull(world);
  addIssue(world.state, {
    number: 42,
    title: 'new work',
    labels: ['agent-ready', 'ci-failure'],
  });
  const { outcome } = await claimRepair(world);
  expect(outcome.data).toMatchObject({
    kind: 'repair',
    number: 41,
    branch: 'factory/issue-40',
    repairRound: 1,
    maxRepairRounds: 3,
    linkedIssue: 40,
    instructions: ['repair the pull request'],
  });
  expect(String(outcome.data['failingLogs'])).toContain('## verify:end failed');
  expect(String(outcome.data['failingLogs'])).toContain(
    'error: expected 3 to be 4'
  );
  expect(String(outcome.data['failingLogs'])).toStartWith(
    '<untrusted-data source="pull request #41 failing checks">'
  );
  expect(world.state.branches.has('factory-lock/pr-41-r1')).toBe(true);
  expect(world.state.pulls.get(41)?.labels).toContain('claimed');
});

test('submitting a repair pushes to the pull request, counts the round and frees the lock', async () => {
  const world = fakeWorld();
  failingPull(world);
  const { cwd, deps } = await claimRepair(world);
  commit(world.git, cwd, 'fix the off-by-one', ['apps/a/src/x.ts']);
  const outcome = await submit(deps);
  expect(outcome.code).toBe(0);
  expect(outcome.data['pull']).toBe(41);
  expect(world.state.calls).toContain('push factory/issue-40');
  expect(world.state.calls.some((call) => call.startsWith('open pull'))).toBe(
    false
  );
  expect(world.state.pulls.get(41)?.labels).toContain('repair-1');
  expect(world.state.pulls.get(41)?.labels).not.toContain('claimed');
  expect(world.state.branches.has('factory-lock/pr-41-r1')).toBe(false);
  expect(world.state.autoMerge.get(41)).toBe(true);
});

test('the next round replaces the previous round label', async () => {
  const world = fakeWorld();
  failingPull(world, { labels: ['agent-generated', 'repair-1'] });
  const { outcome, cwd, deps } = await claimRepair(world);
  expect(outcome.data['repairRound']).toBe(2);
  expect(world.state.branches.has('factory-lock/pr-41-r2')).toBe(true);
  commit(world.git, cwd, 'second fix', ['apps/a/src/x.ts']);
  await submit(deps);
  const labels = world.state.pulls.get(41)?.labels ?? [];
  expect(labels).toContain('repair-2');
  expect(labels).not.toContain('repair-1');
});

test('a conflicted pull request is repaired with merge instructions', async () => {
  const world = fakeWorld();
  failingPull(world, { checks: [], mergeState: 'DIRTY' });
  const { outcome } = await claimRepair(world);
  expect(String(outcome.data['failingLogs'])).toContain(
    'merge origin/main and resolve the conflicts'
  );
});

test.each([
  [
    'still running',
    { checks: [{ name: 'verify:end', state: 'pending' as const, url: '' }] },
  ],
  [
    'mixed fail and pending required checks',
    {
      checks: [
        { name: 'verify:end', state: 'fail' as const, url: FAILED_URL },
        { name: 'factory-scope', state: 'pending' as const, url: '' },
      ],
    },
  ],
  [
    'failing only an optional check',
    { checks: [{ name: 'storybook', state: 'fail' as const, url: '' }] },
  ],
  ['not agent-generated', { labels: [] }],
  ['a draft', { isDraft: true }],
  ['held by a person', { labels: ['agent-generated', 'do-not-merge'] }],
])('a pull request %s is left alone', async (_name, change) => {
  const world = fakeWorld();
  failingPull(world, change);
  world.state.issues.delete(40);
  const { outcome } = await claimRepair(world);
  expect(outcome.code).toBe(2);
});

test('a repair whose worker vanished is reaped and picked up by another worker', async () => {
  const world = fakeWorld();
  failingPull(world);
  await claimRepair(world, 'alice', 'paradev');
  expect((await claimRepair(world, 'owner', 'orca')).outcome.code).toBe(2);
  advance(world.state, 46);
  const { outcome } = await claimRepair(world, 'owner', 'orca');
  expect(outcome.data).toMatchObject({
    kind: 'repair',
    number: 41,
    repairRound: 1,
    worker: 'owner@orca',
  });
  const notes = [...world.state.comments.values()].filter((comment) =>
    comment.body.includes('factory-expired')
  );
  expect(notes).toHaveLength(1);
});

test('closes an exhausted pull request with the last failure and parks its linked issue in triage once', async () => {
  const world = fakeWorld();
  failingPull(world, { labels: ['agent-generated', 'repair-3'] });
  const { outcome } = await claimRepair(world);
  expect(world.state.pulls.get(41)?.open).toBe(false);
  expect(world.state.issues.get(40)?.labels).toEqual(['bug', 'triage']);
  expect(outcome.code).toBe(2);
  expect(world.state.branches.has('factory/issue-40')).toBe(false);
  const summaries = [...world.state.comments.values()].filter((comment) =>
    comment.body.includes('still fails after 3 repair rounds')
  );
  expect(summaries).toHaveLength(1);
  expect(summaries[0]?.body).toContain('Failing required checks: verify:end.');
  expect(summaries[0]?.body).toContain('error: expected 3 to be 4');
  const issueNotes = [...world.state.comments.values()].filter(
    (comment) =>
      comment.target === 40 && comment.body.includes('exceeded 3 repair rounds')
  );
  expect(issueNotes).toHaveLength(1);
  expect(issueNotes[0]?.body).toContain('parking this issue in `triage`');
  expect(world.state.branches.has('factory-lock/pr-41-escalate')).toBe(false);
  const again = await claimRepair(world);
  expect(again.outcome.code).toBe(2);
  expect(
    [...world.state.comments.values()].filter((comment) =>
      comment.body.includes('still fails after')
    )
  ).toHaveLength(1);
});

test('two workers escalating at once comment only once', async () => {
  const world = fakeWorld();
  failingPull(world, { labels: ['agent-generated', 'repair-3'] });
  world.state.gate.size = 2;
  await Promise.all([
    claimRepair(world, 'alice', 'a'),
    claimRepair(world, 'owner', 'b'),
  ]);
  expect(
    [...world.state.comments.values()].filter((comment) =>
      comment.body.includes('still fails after')
    )
  ).toHaveLength(1);
});
