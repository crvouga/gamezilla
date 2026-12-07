import { expect, test } from 'bun:test';
import { parseArgs, runFactory } from './factory';
import { fakeDeps, fakeWorld } from './factory-fake';
import { addIssue, addPull } from './factory-fake-state';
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
      'needs-human': 0,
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
      expiresAt: null,
      live: false,
    },
    {
      branch: 'factory-lock/pr-9-r2',
      target: 9,
      worker: 'alice@laptop',
      expiresAt: '2026-12-07T12:45:00.000Z',
      live: true,
    },
  ]);
  expect(outcome.data['agentPulls']).toEqual([
    {
      number: 9,
      title: 'PR 9',
      mergeState: 'BLOCKED',
      autoMerge: true,
      repairRound: 1,
      failing: ['verify:end'],
      pending: [],
    },
  ]);
});

test('reports the factory as paused when any open issue carries the pause label', async () => {
  const world = fakeWorld();
  addIssue(world.state, { title: 'control', labels: ['factory-paused'] });
  const outcome = await status(fakeDeps(world));
  expect(outcome.data['paused']).toBe(true);
});

test('parses positional arguments, valued flags and boolean flags', () => {
  const args = parseArgs([
    'release',
    '--reason',
    'blocked on #3',
    '--needs-human',
  ]);
  expect(args.command).toBe('release');
  expect(args.flags.get('reason')).toBe('blocked on #3');
  expect(args.flags.get('needs-human')).toBe('true');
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
