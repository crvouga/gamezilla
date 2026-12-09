import { expect, test } from 'bun:test';
import { parseArgs, runFactory } from './factory';
import { fakeDeps, fakeWorld } from './factory-fake';
import { addIssue, addPull, advance } from './factory-fake-state';
import { next } from './factory-next';
import { init, labelSpecs, status } from './factory-status';

test('creates every missing factory label once and is idempotent', async () => {
  const world = fakeWorld();
  world.state.labels.add('agent-ready');
  const deps = fakeDeps(world);
  const first = await init(deps);
  expect(first.code).toBe(0);
  const created = world.state.calls.filter((call) =>
    call.startsWith('create label')
  );
  expect(created).toContain('create label claimed');
  expect(created).toContain('create label repair-3');
  expect(created).not.toContain('create label agent-ready');
  const again = await init(deps);
  expect(again.data['labelsCreated']).toEqual([]);
});

test('only reports missing labels when they are managed outside the CLI', async () => {
  const world = fakeWorld();
  const deps = {
    ...fakeDeps(world),
    config: { ...fakeDeps(world).config, createLabels: false },
  };
  const outcome = await init(deps);
  expect(outcome.code).toBe(1);
  expect(outcome.data['labelsMissing']).toContain('factory-paused');
  expect(world.state.labels.size).toBe(0);
});

test('fails when the signed-in account cannot push', async () => {
  const world = fakeWorld();
  const outcome = await init(fakeDeps(world, { login: 'stranger' }));
  expect(outcome.code).toBe(1);
  expect(outcome.message).toContain('cannot push');
});

test('declares a distinct color for every label', () => {
  const specs = labelSpecs(fakeDeps(fakeWorld()).config);
  expect(new Set(specs.map((spec) => spec.name)).size).toBe(specs.length);
  for (const spec of specs) expect(spec.color).toMatch(/^[0-9a-f]{6}$/);
});

test('reports pause, queue depth, live claims and agent pull requests', async () => {
  const world = fakeWorld();
  addIssue(world.state, {
    number: 1,
    title: 'a',
    labels: ['agent-ready', 'ci-failure'],
  });
  addIssue(world.state, { number: 2, title: 'b', labels: ['agent-ready'] });
  addIssue(world.state, { number: 3, title: 'goal', labels: ['goal'] });
  addPull(world.state, {
    number: 9,
    headRef: 'factory/issue-77',
    checks: [{ name: 'verify:end', state: 'fail', url: '' }],
    labels: ['agent-generated', 'repair-1'],
  });
  await next(fakeDeps(world), 'worker');
  const outcome = await status(fakeDeps(world));
  expect(outcome.data['paused']).toBe(false);
  expect(outcome.data['queue']).toEqual({
    byLabel: {
      'agent-ready': 2,
      goal: 1,
      triage: 0,
      'ci-failure': 1,
      claimed: 0,
    },
    eligibleIssues: [1, 2],
    repairs: [],
    goals: [3],
  });
  expect(outcome.data['claims']).toEqual([
    {
      branch: 'factory/issue-77',
      target: 77,
      worker: null,
      platform: null,
      cli: null,
      model: null,
      vendor: null,
      expiresAt: null,
      live: false,
      expired: false,
    },
    {
      branch: 'factory-lock/pr-9-r2',
      target: 9,
      worker: 'alice@t3code',
      platform: 't3code',
      cli: 'claude',
      model: 'claude-sonnet-4-6',
      vendor: 'anthropic',
      expiresAt: '2026-12-07T12:45:00.000Z',
      live: true,
      expired: false,
    },
  ]);
});

test('reports activeClaimsByBudget and sidebar-friendly nextCandidates', async () => {
  const world = fakeWorld();
  addIssue(world.state, {
    number: 1,
    title: 'Bug report: Avoid popups triggered from navigation',
    labels: ['agent-ready', 'bug-report'],
  });
  addIssue(world.state, {
    number: 2,
    title: 'SLO failing in prd: Saves rarely lag',
    labels: ['agent-ready'],
  });
  addIssue(world.state, { number: 3, title: 'goal', labels: ['goal'] });
  addPull(world.state, {
    number: 9,
    title: 'SLO failing in prd: Saves are confirmed quickly',
    headRef: 'factory/issue-77',
    checks: [{ name: 'verify:end', state: 'fail', url: '' }],
    labels: ['agent-generated', 'repair-1'],
  });
  await next(fakeDeps(world), 'worker');
  const outcome = await status(fakeDeps(world));
  expect(outcome.data['activeClaimsByBudget']).toEqual({
    claude: 1,
    codex: 0,
  });
  expect(outcome.data['nextCandidates']).toEqual([
    {
      kind: 'issue',
      number: 1,
      threadTitle: 'Factory · fix #1 · Avoid popups triggered from navigation',
    },
    {
      kind: 'issue',
      number: 2,
      threadTitle: 'Factory · fix #2 · SLO (prd): Saves rarely lag',
    },
    {
      kind: 'goal',
      number: 3,
      threadTitle: 'Factory · plan goal #3 · goal',
    },
  ]);
});

test('reports agent pull provenance, platforms, idle health stall signal, and operatorActions', async () => {
  const world = fakeWorld();
  addPull(world.state, {
    number: 9,
    headRef: 'factory/issue-77',
    checks: [{ name: 'verify:end', state: 'fail', url: '' }],
    labels: ['agent-generated', 'repair-1'],
  });
  addIssue(world.state, {
    number: 5,
    title: 'stale',
    labels: ['agent-ready'],
    createdAt: '2026-12-07T09:00:00.000Z',
  });
  const outcome = await status(fakeDeps(world));
  expect(outcome.data['agentPulls']).toEqual([
    {
      number: 9,
      title: 'PR 9',
      mergeState: 'BLOCKED',
      autoMerge: true,
      repairRound: 1,
      provenance: {
        platform: 'unknown',
        cli: 'unknown',
        model: 'unknown',
        vendor: 'unknown',
      },
      failing: ['verify:end'],
      pending: [],
    },
  ]);
  expect(outcome.data['reviewersConfigured']).toBe(false);
  expect(outcome.data['quotaBudgets']).toEqual(
    fakeDeps(world).config.quotaBudgets
  );
  expect(outcome.data['operatorActions']).toEqual([]);
  expect(outcome.data['health']).toEqual({
    stalled: true,
    idleAlertMinutes: 120,
    oldestEligibleAt: '2026-12-07T09:00:00.000Z',
    waitMinutes: 180,
    reason: 'no active claims while eligible work waited 180m (threshold 120m)',
  });
});

test('reports the factory as paused when any open issue carries the pause label', async () => {
  const world = fakeWorld();
  addIssue(world.state, { title: 'control', labels: ['factory-paused'] });
  const outcome = await status(fakeDeps(world));
  expect(outcome.data['paused']).toBe(true);
});

test('parses positional arguments, valued flags and boolean flags', () => {
  const args = parseArgs(['release', '--reason', 'blocked on #3', '--help']);
  expect(args.command).toBe('release');
  expect(args.flags.get('reason')).toBe('blocked on #3');
  expect(args.flags.get('help')).toBe('true');
  expect(
    parseArgs(['close-fixed', '12', '--evidence=passes']).flags.get('evidence')
  ).toBe('passes');
});

test('exits 1 with usage for an unknown command and 0 for help', async () => {
  const world = fakeWorld();
  const unknown = await runFactory(['frobnicate'], () => fakeDeps(world));
  expect(unknown.code).toBe(1);
  expect(String(unknown.data['usage'])).toContain('plan-submit');
  expect((await runFactory(['help'], () => fakeDeps(world))).code).toBe(0);
});

test('turns a thrown error into exit 1 with the message as JSON', async () => {
  const world = fakeWorld();
  const outcome = await runFactory(['close-fixed', 'abc'], () =>
    fakeDeps(world)
  );
  expect(outcome.code).toBe(1);
  expect(outcome.data).toEqual({
    ok: false,
    error: 'close-fixed needs an issue number',
  });
});

test('prints the harness prompt', async () => {
  const outcome = await runFactory(['prompt'], () => fakeDeps(fakeWorld()));
  expect(outcome.data['prompt']).toBe('run next');
});

test('reports capacity, availableBudgets, and distinguishes expired leases from open PR branches', async () => {
  const world = fakeWorld();
  const base = fakeDeps(world);
  const config = { ...base.config, maxActiveClaims: 2 };
  addIssue(world.state, { number: 10, title: 'first' });
  addIssue(world.state, { number: 11, title: 'second' });
  addIssue(world.state, { number: 12, title: 'third' });
  addPull(world.state, { number: 99, headRef: 'factory/issue-98' });
  await next(fakeDeps(world, { config }), 'worker');
  const firstStatus = await status(fakeDeps(world, { config }));
  expect(firstStatus.data['hasExpiredClaims']).toBe(false);
  expect(firstStatus.data['capacity']).toEqual({
    activeClaims: 1,
    maxActiveClaims: 2,
    availableSlots: 1,
    readyToDispatch: true,
    availableBudgets: ['claude', 'codex'],
  });
  await next(fakeDeps(world, { config }), 'worker');
  const fullStatus = await status(fakeDeps(world, { config }));
  expect(fullStatus.data['capacity']).toEqual({
    activeClaims: 2,
    maxActiveClaims: 2,
    availableSlots: 0,
    readyToDispatch: false,
    availableBudgets: ['codex'],
  });
  advance(world.state, 46);
  const lapsedStatus = await status(fakeDeps(world, { config }));
  expect(lapsedStatus.data['hasExpiredClaims']).toBe(true);
});
