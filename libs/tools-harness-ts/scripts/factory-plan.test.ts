import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { type FakeWorld, fakeDeps, fakeWorld } from './factory-fake';
import { TEST_CONFIG } from './factory-fake-config';
import { addIssue } from './factory-fake-state';
import { next } from './factory-next';
import { childBody, planErrors, planSubmit } from './factory-plan';

const PLAN = [
  {
    title: 'Add the score model',
    body: 'Model the score.',
    acceptanceCriteria: ['score.test.ts covers ties'],
  },
  {
    title: 'Render the score',
    body: 'Show it on the board.',
    acceptanceCriteria: ['the board shows the score'],
    blockedBy: [0],
  },
];

async function plannerFor(world: FakeWorld, login = 'alice') {
  addIssue(world.state, {
    number: 50,
    title: 'Scoreboard',
    body: 'Build a scoreboard.',
    labels: ['goal'],
    createdAt: '2026-12-07T11:00:00Z',
  });
  const outcome = await next(fakeDeps(world, { login }), 'planner');
  const cwd = String(outcome.data['worktreePath']);
  return { outcome, deps: fakeDeps(world, { login, cwd }) };
}

function children(world: FakeWorld) {
  return [...world.state.issues.values()].filter((issue) =>
    issue.body.includes('Parent: #50')
  );
}

test('claims a trusted goal and hands back planning instructions', async () => {
  const world = fakeWorld();
  const { outcome } = await plannerFor(world);
  expect(outcome.data).toMatchObject({
    kind: 'goal',
    number: 50,
    maxChildIssues: 5,
    instructions: ['plan the goal'],
  });
  expect(world.state.branches.has('factory-lock/goal-50')).toBe(true);
  expect(world.state.issues.get(50)?.labels).toContain('claimed');
});

test('workers never take goals and planners never take issues', async () => {
  const world = fakeWorld();
  addIssue(world.state, { number: 50, title: 'g', labels: ['goal'] });
  expect((await next(fakeDeps(world), 'worker')).code).toBe(2);
  const other = fakeWorld();
  addIssue(other.state, { number: 51, title: 'i' });
  expect((await next(fakeDeps(other), 'planner')).code).toBe(2);
});

test('skips a goal filed by an untrusted author', async () => {
  const world = fakeWorld();
  addIssue(world.state, {
    number: 50,
    title: 'g',
    labels: ['goal'],
    author: 'stranger',
  });
  expect((await next(fakeDeps(world), 'planner')).code).toBe(2);
});

test('creates ready children with parent and blocker links and marks the goal planned', async () => {
  const world = fakeWorld();
  const { deps } = await plannerFor(world);
  const outcome = await planSubmit(deps, 50, JSON.stringify(PLAN));
  expect(outcome.code).toBe(0);
  const [first, second] = children(world);
  expect(first?.title).toBe('Add the score model');
  expect(first?.labels).toEqual(['agent-ready']);
  expect(first?.body).toContain('- [ ] score.test.ts covers ties');
  expect(second?.body).toContain(`Blocked by #${String(first?.number)}`);
  expect(outcome.data['children']).toEqual([first?.number, second?.number]);
  const goal = world.state.issues.get(50);
  expect(goal?.labels).toContain('planned');
  expect(goal?.labels).not.toContain('goal');
  expect(goal?.labels).not.toContain('claimed');
  expect(world.state.branches.has('factory-lock/goal-50')).toBe(false);
  expect(outcome.data['warning']).toBeUndefined();
  expect((await planSubmit(deps, 50, JSON.stringify(PLAN))).message).toContain(
    'already finished'
  );
  expect(children(world)).toHaveLength(2);
});

test('a rerun after a crash creates only the missing children', async () => {
  const world = fakeWorld();
  const { deps } = await plannerFor(world);
  addIssue(world.state, {
    number: 60,
    title: 'Add the score model',
    body: childBody(50, 0, present(PLAN[0], 'the first child'), []),
    createdAt: '2026-12-07T11:30:00Z',
  });
  const outcome = await planSubmit(deps, 50, JSON.stringify(PLAN));
  const created = children(world).filter((issue) => issue.number !== 60);
  expect(created).toHaveLength(1);
  expect(outcome.data['children']).toEqual([60, created[0]?.number]);
  expect(created[0]?.body).toContain('Blocked by #60');
});

test.each([
  ['not JSON', '{', 'the plan is not valid JSON'],
  ['empty', '[]', 'the plan must have 1 to 5 children'],
  [
    'a forward blocker',
    JSON.stringify([{ ...PLAN[0], blockedBy: [1] }, PLAN[1]]),
    'child 0 may only be blocked by an earlier child, not 1',
  ],
  [
    'missing criteria',
    JSON.stringify([{ ...PLAN[0], acceptanceCriteria: [' '] }]),
    'child 0 needs at least one acceptance criterion',
  ],
])(
  'rejects a plan that is %s without creating issues',
  async (_name, text, error) => {
    const world = fakeWorld();
    const { deps } = await plannerFor(world);
    const outcome = await planSubmit(deps, 50, text);
    expect(outcome.code).toBe(1);
    expect(outcome.data['errors']).toContain(error);
    expect(children(world)).toHaveLength(0);
  }
);

test('rejects too many children', () => {
  const many = Array.from({ length: 6 }, () => PLAN[0]);
  expect(planErrors(TEST_CONFIG, many)).toEqual([
    'the plan must have 1 to 5 children',
  ]);
});

test('warns when the planner is not trusted, since workers would skip the children', async () => {
  const world = fakeWorld();
  const { deps } = await plannerFor(world, 'bob');
  const outcome = await planSubmit(deps, 50, JSON.stringify(PLAN));
  expect(String(outcome.data['warning'])).toContain('not in trusted');
});

test('wait until their blocker closes', async () => {
  const world = fakeWorld();
  const { deps } = await plannerFor(world);
  await planSubmit(deps, 50, JSON.stringify(PLAN));
  const [first, second] = children(world);
  const taken = await next(fakeDeps(world, { platform: 't3code' }), 'worker');
  expect(taken.data['number']).toBe(first?.number);
  expect(
    (await next(fakeDeps(world, { platform: 'paradev' }), 'worker')).code
  ).toBe(2);
  if (first !== undefined)
    world.state.issues.set(first.number, { ...first, open: false });
  const unblocked = await next(
    fakeDeps(world, { platform: 'paradev' }),
    'worker'
  );
  expect(unblocked.data['number']).toBe(second?.number);
});

test('rejects plan-submit when factory-paused is active', async () => {
  const world = fakeWorld();
  const { deps } = await plannerFor(world);
  addIssue(world.state, {
    number: 99,
    title: 'pause',
    labels: ['factory-paused'],
  });
  const outcome = await planSubmit(deps, 50, JSON.stringify(PLAN));
  expect(outcome.code).toBe(1);
  expect(outcome.message).toContain('paused');
});
