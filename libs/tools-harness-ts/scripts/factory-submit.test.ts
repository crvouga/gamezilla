import { expect, test } from 'bun:test';
import { activeClaim } from './factory-claim-records';
import { commit, type FakeWorld, fakeDeps, fakeWorld } from './factory-fake';
import { addIssue, advance } from './factory-fake-state';
import { closeFixed } from './factory-lifecycle';
import { next } from './factory-next';
import { submit } from './factory-submit';

async function claimIssue(
  world: FakeWorld,
  labels: readonly string[] = ['agent-ready']
) {
  addIssue(world.state, { number: 30, title: 'Fix the scoreboard', labels });
  const outcome = await next(fakeDeps(world), 'worker');
  const cwd = String(outcome.data['worktreePath']);
  return { cwd, deps: fakeDeps(world, { cwd }) };
}

function pullFor(world: FakeWorld, branch: string) {
  return [...world.state.pulls.values()].find(
    (pull) => pull.headRef === branch
  );
}

test('verifies, pushes, opens the pull request, arms auto-merge and releases the claim', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world);
  commit(world.git, cwd, 'add failing test\n\nFactory-Worker: alice@laptop', [
    'apps/a/src/score.test.ts',
  ]);
  commit(world.git, cwd, 'fix score', ['apps/a/src/score.ts']);
  const outcome = await submit(deps);
  expect(outcome.code).toBe(0);
  const pull = pullFor(world, 'factory/issue-30');
  expect(pull?.title).toBe('Fix the scoreboard');
  expect(pull?.body).toStartWith('Fixes #30\n');
  expect(pull?.body).toContain('- `verify`: passed');
  expect(pull?.body).toEndWith('Factory-Worker: alice@laptop');
  expect(pull?.labels).toEqual(['agent-generated']);
  expect(world.state.autoMerge.get(pull?.number ?? 0)).toBe(true);
  expect(world.state.calls).toContain('add trailer');
  const order = world.state.calls.filter((call) =>
    /^(push|open pull|auto-merge)/.test(call)
  );
  expect(order).toEqual([
    'push factory/issue-30',
    'open pull factory/issue-30',
    `auto-merge #${String(pull?.number)} delete-branch`,
  ]);
  expect(world.state.issues.get(30)?.labels).not.toContain('claimed');
  expect(
    activeClaim([...world.state.comments.values()], world.state.clock.now)
  ).toBeUndefined();
  expect((await submit(deps)).message).toContain('already finished');
});

test('enqueues without deleting the branch when a merge queue exists', async () => {
  const world = fakeWorld();
  world.state.queue.enabled = true;
  const { cwd, deps } = await claimIssue(world);
  commit(world.git, cwd, 'fix', ['apps/a/src/x.ts']);
  await submit(deps);
  const pull = pullFor(world, 'factory/issue-30');
  expect(world.state.autoMerge.get(pull?.number ?? 0)).toBe(false);
});

test('regression guard reports whether the new test fails on main', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world);
  commit(world.git, cwd, 'fix', ['apps/a/src/x.test.ts', 'apps/a/src/x.ts']);
  world.files.store.set(`${cwd}/apps/a/src/x.test.ts`, 'test body');
  world.shellFailures.set("test 'apps/a/src/x.test.ts'", {
    status: 1,
    stdout: '',
    stderr: 'fails',
  });
  const outcome = await submit(deps);
  expect(String(outcome.data['regressionGuard'])).toStartWith(
    'Passed: the changed tests'
  );
  const probe = world.shellCalls.find((call) =>
    call.endsWith(": test 'apps/a/src/x.test.ts'")
  );
  const probeDir = probe?.split(': ')[0] ?? '';
  expect(probeDir).toStartWith('/worktrees/guard-');
  expect(world.files.store.get(`${probeDir}/apps/a/src/x.test.ts`)).toBe(
    'test body'
  );
  expect(world.git.worktrees.size).toBe(1);
});

test('regression guard warns, without blocking, when no test changed', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world);
  commit(world.git, cwd, 'fix', ['apps/a/src/x.ts']);
  const outcome = await submit(deps);
  expect(outcome.code).toBe(0);
  expect(outcome.data['regressionGuard']).toBe(
    'Warning: no test file was added or changed.'
  );
});

test('stops before pushing when local verification fails', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world);
  commit(world.git, cwd, 'fix', ['apps/a/src/x.ts']);
  world.shellFailures.set('verify', {
    status: 1,
    stdout: 'lint: 3 errors',
    stderr: '',
  });
  const outcome = await submit(deps);
  expect(outcome.code).toBe(1);
  expect(outcome.data['output']).toContain('lint: 3 errors');
  expect(world.state.calls.some((call) => call.startsWith('push'))).toBe(false);
});

test('refuses protected paths unless the issue allows governance changes', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world);
  commit(world.git, cwd, 'edit workflow', ['.github/workflows/deploy.yml']);
  const outcome = await submit(deps);
  expect(outcome.code).toBe(1);
  expect(outcome.data['violations']).toEqual([
    '.github/workflows/deploy.yml is protected; an agent change to it needs the allow-governance-change label',
  ]);
  expect(world.state.calls.some((call) => call.startsWith('push'))).toBe(false);
});

test('carries the governance label to the pull request when the issue has it', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world, [
    'agent-ready',
    'allow-governance-change',
  ]);
  commit(world.git, cwd, 'edit workflow', ['.github/workflows/deploy.yml']);
  expect((await submit(deps)).code).toBe(0);
  expect(pullFor(world, 'factory/issue-30')?.labels).toEqual([
    'agent-generated',
    'allow-governance-change',
  ]);
});

test('lets a ci-failure issue carry protected paths and the governance label to its pull request', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world, ['ci-failure']);
  commit(world.git, cwd, 'edit workflow', ['.github/workflows/deploy.yml']);
  expect((await submit(deps)).code).toBe(0);
  expect(pullFor(world, 'factory/issue-30')?.labels).toEqual([
    'agent-generated',
    'allow-governance-change',
  ]);
});

test('aborts when the claim lapsed, before verifying or pushing', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world);
  commit(world.git, cwd, 'fix', ['apps/a/src/x.ts']);
  advance(world.state, 46);
  const outcome = await submit(deps);
  expect(outcome.code).toBe(1);
  expect(outcome.message).toContain('no longer held');
  expect(world.shellCalls.filter((call) => call.endsWith(': verify'))).toEqual(
    []
  );
});

test('refuses a dirty worktree and an empty branch', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world);
  expect((await submit(deps)).message).toContain('no commits');
  world.git.worktrees.get(cwd)?.dirty.push(' M apps/a.ts');
  expect((await submit(deps)).message).toContain('commit or discard');
});

test('reports a rejected push with the command that recovers', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world);
  commit(world.git, cwd, 'fix', ['apps/a/src/x.ts']);
  world.git.rejectPush.value = true;
  const outcome = await submit(deps);
  expect(outcome.code).toBe(1);
  expect(outcome.message).toContain(
    'git pull --no-rebase origin factory/issue-30'
  );
  world.git.rejectPush.value = false;
  expect((await submit(deps)).code).toBe(0);
});

test('closes the claimed issue with evidence and frees its branch', async () => {
  const world = fakeWorld();
  const { deps } = await claimIssue(world);
  const outcome = await closeFixed(
    deps,
    30,
    'bun test score.test.ts passes on main'
  );
  expect(outcome.code).toBe(0);
  expect(world.state.issues.get(30)?.open).toBe(false);
  expect(world.state.branches.has('factory/issue-30')).toBe(false);
  const bodies = [...world.state.comments.values()].map(
    (comment) => comment.body
  );
  expect(
    bodies.some((body) =>
      body.includes('bun test score.test.ts passes on main')
    )
  ).toBe(true);
});

test('refuses an issue the worker does not hold', async () => {
  const world = fakeWorld();
  const { deps } = await claimIssue(world);
  expect((await closeFixed(deps, 31, 'x')).code).toBe(1);
});
