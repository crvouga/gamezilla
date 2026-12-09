import { expect, test } from 'bun:test';
import { activeClaim } from './factory-claim-records';
import { parseFactoryConfig } from './factory-config';
import { commit, type FakeWorld, fakeDeps, fakeWorld } from './factory-fake';
import { TEST_CONFIG } from './factory-fake-config';
import { addIssue, addPull, advance } from './factory-fake-state';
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
  commit(world.git, cwd, 'add failing test\n\nFactory-Worker: alice@t3code', [
    'apps/a/src/score.test.ts',
  ]);
  commit(world.git, cwd, 'fix score', ['apps/a/src/score.ts']);
  const outcome = await submit(deps);
  expect(outcome.code).toBe(0);
  const pull = pullFor(world, 'factory/issue-30');
  expect(pull?.title).toBe('Fix the scoreboard');
  expect(pull?.body).toStartWith('Fixes #30\n');
  expect(pull?.body).toContain('- `verify`: passed');
  expect(pull?.body).toContain('Factory-Worker: alice@t3code');
  expect(pull?.body).toContain('Factory-Platform: t3code');
  expect(pull?.body).toEndWith('Factory-Vendor: anthropic');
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

test('refuses plain submit on protected paths even for ci-failure or governance-labeled issues', async () => {
  for (const labels of [
    ['agent-ready'],
    ['ci-failure'],
    ['agent-ready', 'allow-governance-change'],
  ]) {
    const world = fakeWorld();
    const { cwd, deps } = await claimIssue(world, labels);
    commit(world.git, cwd, 'edit workflow', ['.github/workflows/deploy.yml']);
    const outcome = await submit(deps);
    expect(outcome.code).toBe(1);
    expect(outcome.data['violations']).toEqual([
      '.github/workflows/deploy.yml is protected; an agent change to it needs the allow-governance-change label',
    ]);
    expect(world.state.calls.some((call) => call.startsWith('push'))).toBe(
      false
    );
  }
});

test('submits protected paths as a human-reviewed draft proposal without auto-merge or governance label', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world, ['ci-failure']);
  commit(world.git, cwd, 'edit workflow', ['.github/workflows/deploy.yml']);
  const outcome = await submit(deps, { proposeProtected: true });
  expect(outcome.code).toBe(0);
  expect(outcome.data['proposal']).toBe(true);
  expect(outcome.data['autoMerge']).toBe(false);
  expect(outcome.data['tier1Paths']).toEqual(['.github/workflows/deploy.yml']);
  const pull = pullFor(world, 'factory/issue-30');
  expect(pull?.isDraft).toBe(true);
  expect(pull?.labels).toEqual(['agent-generated']);
  expect(pull?.body).toContain('## Governance proposal');
  expect(pull?.body).toContain('`.github/workflows/deploy.yml`');
  expect(world.state.autoMerge.has(pull?.number ?? 0)).toBe(false);
  expect(world.state.calls).toContain('open draft pull factory/issue-30');
});

test('disables auto-merge when a repair proposal touches protected paths', async () => {
  const world = fakeWorld();
  addIssue(world.state, {
    number: 40,
    title: 'Fix release workflow',
    labels: ['ci-failure'],
  });
  addPull(world.state, {
    number: 41,
    headRef: 'factory/issue-40',
    body: 'Fixes #40\n\nFactory-Worker: bob@desk',
    autoMerge: true,
    checks: [{ name: 'verify:end', state: 'fail', url: '' }],
  });
  world.state.autoMerge.set(41, true);
  const nextOutcome = await next(fakeDeps(world), 'worker');
  const cwd = String(nextOutcome.data['worktreePath']);
  const deps = fakeDeps(world, { cwd });
  commit(world.git, cwd, 'propose workflow repair', [
    '.github/workflows/deploy.yml',
  ]);
  const outcome = await submit(deps, { proposeProtected: true });
  expect(outcome.code).toBe(0);
  expect(world.state.calls).toContain('disable-auto-merge #41');
  expect(world.state.pulls.get(41)?.autoMerge).toBe(false);
  expect(world.state.pulls.get(41)?.labels).not.toContain(
    'allow-governance-change'
  );
  const notes = [...world.state.comments.values()].map(
    (comment) => comment.body
  );
  expect(
    notes.some(
      (body) =>
        body.includes('Auto-merge was disabled') &&
        body.includes('.github/workflows/deploy.yml')
    )
  ).toBe(true);
});

test('submits product-only fixes for ci-failure issues normally with auto-merge and without governance label', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world, ['ci-failure']);
  commit(world.git, cwd, 'fix app code', ['apps/a/src/x.ts']);
  const outcome = await submit(deps);
  expect(outcome.code).toBe(0);
  const pull = pullFor(world, 'factory/issue-30');
  expect(pull?.isDraft).toBe(false);
  expect(pull?.labels).toEqual(['agent-generated']);
  expect(world.state.autoMerge.get(pull?.number ?? 0)).toBe(true);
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

test('queues Tier 2 changes as draft proposals until reviewers exist, then arms auto-merge with provenance', async () => {
  const worldA = fakeWorld();
  const claimedA = await claimIssue(worldA);
  commit(worldA.git, claimedA.cwd, 'edit auth', ['libs/auth-server-ts/a.ts']);
  expect((await submit(claimedA.deps)).code).toBe(1);
  const proposal = await submit(claimedA.deps, { proposeProtected: true });
  expect(proposal.code).toBe(0);
  expect(proposal.data['proposal']).toBe(true);
  expect(proposal.data['tier2Paths']).toEqual(['libs/auth-server-ts/a.ts']);

  const withReviewer = parseFactoryConfig(
    JSON.stringify({
      ...TEST_CONFIG,
      reviewers: [
        { login: 'reviewer-codex', platform: 'paradev', vendor: 'openai' },
      ],
    }),
    'with reviewer'
  );
  const worldB = fakeWorld();
  addIssue(worldB.state, { number: 31, title: 'Auth update' });
  const nextOutcome = await next(
    fakeDeps(worldB, { config: withReviewer, platform: 't3code' }),
    'worker'
  );
  const cwdB = String(nextOutcome.data['worktreePath']);
  commit(worldB.git, cwdB, 'update auth', ['libs/auth-server-ts/b.ts']);
  const submitted = await submit(
    fakeDeps(worldB, { config: withReviewer, platform: 't3code', cwd: cwdB })
  );
  expect(submitted.code).toBe(0);
  const pull = pullFor(worldB, 'factory/issue-31');
  expect(pull?.isDraft).toBe(false);
  expect(pull?.body).toContain('## Review-protected scope (Tier 2)');
  expect(worldB.state.autoMerge.get(pull?.number ?? 0)).toBe(true);
});

test('blocks submit when factory-paused is active', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world);
  commit(world.git, cwd, 'fix', ['apps/a/src/x.ts']);
  addIssue(world.state, {
    number: 99,
    title: 'pause',
    labels: ['factory-paused'],
  });
  const outcome = await submit(deps);
  expect(outcome.code).toBe(1);
  expect(outcome.message).toContain('paused');
});

test('blocks closeFixed and aborts submit before push when factory-paused activates mid-verification', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world);
  commit(world.git, cwd, 'fix', ['apps/a/src/x.ts']);
  const pausedMidVerify = {
    ...deps,
    shell: async (command: string, dir: string) => {
      if (command === 'verify')
        addIssue(world.state, {
          number: 99,
          title: 'pause',
          labels: ['factory-paused'],
        });
      return deps.shell(command, dir);
    },
  };
  const submitOutcome = await submit(pausedMidVerify);
  expect(submitOutcome.code).toBe(1);
  expect(submitOutcome.data['paused']).toBe(true);
  expect(world.state.calls.some((call) => call.startsWith('push'))).toBe(false);

  const closeOutcome = await closeFixed(deps, 30, 'already green');
  expect(closeOutcome.code).toBe(1);
  expect(closeOutcome.data['paused']).toBe(true);
  expect(world.state.issues.get(30)?.open).toBe(true);
});

test('auto-renews the claim lease across long verification and cleans up keepalive timer', async () => {
  const world = fakeWorld();
  const { cwd, deps } = await claimIssue(world);
  commit(world.git, cwd, 'fix', ['apps/a/src/x.ts']);
  advance(world.state, 35);
  let stopped = false;
  let scheduledMs = 0;
  const longVerifyDeps = {
    ...deps,
    schedule: (ms: number, run: () => void) => {
      scheduledMs = ms;
      run();
      return () => {
        stopped = true;
      };
    },
    shell: async (command: string, dir: string) => {
      if (command === 'verify') advance(world.state, 30);
      return deps.shell(command, dir);
    },
  };
  const outcome = await submit(longVerifyDeps);
  expect(outcome.code).toBe(0);
  expect(scheduledMs).toBe(15 * 60_000);
  expect(stopped).toBe(true);
  expect(pullFor(world, 'factory/issue-30')).toBeDefined();
});
