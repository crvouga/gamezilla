import { expect, test } from 'bun:test';
import { activeClaim } from './factory-claim-records';
import { type FakeWorld, fakeDeps, fakeWorld } from './factory-fake';
import { addIssue, addPull, advance } from './factory-fake-state';
import { reap, updateBehind } from './factory-housekeeping';
import { next } from './factory-next';

const REAPER = { login: 'github-actions[bot]', platform: 'github-actions' };

async function reapNow(world: FakeWorld) {
  const deps = fakeDeps(world, REAPER);
  return reap(deps, await deps.gh.openPulls());
}

async function claimedIssue(world: FakeWorld) {
  addIssue(world.state, { number: 30, title: 'Fix the scoreboard' });
  const outcome = await next(
    fakeDeps(world, { platform: 'paradev' }),
    'worker'
  );
  expect(outcome.code).toBe(0);
}

function expiryNotes(world: FakeWorld) {
  return [...world.state.comments.values()].filter((comment) =>
    comment.body.includes('factory-expired')
  );
}

function staleBranch(world: FakeWorld, branch: string, minutesOld: number) {
  const date = new Date(
    world.state.clock.now.getTime() - minutesOld * 60_000
  ).toISOString();
  world.state.commits.set(`sha-${branch}`, { tree: 't', date, message: 'x' });
  world.state.branches.set(branch, `sha-${branch}`);
}

test('expires a lapsed claim, frees the issue and deletes its branch', async () => {
  const world = fakeWorld();
  await claimedIssue(world);
  advance(world.state, 46);
  const report = await reapNow(world);
  expect(report).toEqual({
    expired: ['factory/issue-30'],
    deleted: ['factory/issue-30'],
    disarmed: [],
    parked: [],
  });
  expect(world.state.branches.has('factory/issue-30')).toBe(false);
  expect(world.state.issues.get(30)?.labels).not.toContain('claimed');
  expect(expiryNotes(world)).toHaveLength(1);
  expect(
    activeClaim([...world.state.comments.values()], world.state.clock.now)
  ).toBeUndefined();
});

test('a killed worker frees its issue within the lease plus one reaper interval', async () => {
  const world = fakeWorld();
  await claimedIssue(world);
  advance(world.state, 45 + 10);
  await reapNow(world);
  const outcome = await next(
    fakeDeps(world, { login: 'owner', platform: 'orca' }),
    'worker'
  );
  expect(outcome.data).toMatchObject({ number: 30, worker: 'owner@orca' });
});

test('leaves a live claim alone', async () => {
  const world = fakeWorld();
  await claimedIssue(world);
  advance(world.state, 30);
  expect(await reapNow(world)).toEqual({
    expired: [],
    deleted: [],
    disarmed: [],
    parked: [],
  });
  expect(world.state.branches.has('factory/issue-30')).toBe(true);
  expect(world.state.issues.get(30)?.labels).toContain('claimed');
});

test('expires the claim but keeps a branch that backs an open pull request', async () => {
  const world = fakeWorld();
  await claimedIssue(world);
  addPull(world.state, { number: 31, headRef: 'factory/issue-30' });
  advance(world.state, 46);
  expect(await reapNow(world)).toEqual({
    expired: ['factory/issue-30'],
    deleted: [],
    disarmed: [],
    parked: [],
  });
  expect(world.state.branches.has('factory/issue-30')).toBe(true);
});

test('gives a claimless branch the grace period before deleting it', async () => {
  const world = fakeWorld();
  addIssue(world.state, { number: 7, title: 'x' });
  staleBranch(world, 'factory/issue-7', 2);
  staleBranch(world, 'factory-lock/pr-8-r1', 6);
  expect(await reapNow(world)).toEqual({
    expired: [],
    deleted: ['factory-lock/pr-8-r1'],
    disarmed: [],
    parked: [],
  });
  advance(world.state, 4);
  expect((await reapNow(world)).deleted).toEqual(['factory/issue-7']);
});

test('ignores branches that are not factory locks', async () => {
  const world = fakeWorld();
  staleBranch(world, 'factory-notes', 600);
  staleBranch(world, 'factory/issue-x', 600);
  staleBranch(world, 'feature/issue-3', 600);
  expect(await reapNow(world)).toEqual({
    expired: [],
    deleted: [],
    disarmed: [],
    parked: [],
  });
  expect(world.state.branches.has('factory-notes')).toBe(true);
  expect(world.state.branches.has('factory/issue-x')).toBe(true);
});

test('is idempotent: a second pass posts no second expiry note', async () => {
  const world = fakeWorld();
  await claimedIssue(world);
  addPull(world.state, { number: 31, headRef: 'factory/issue-30' });
  advance(world.state, 46);
  await reapNow(world);
  expect(await reapNow(world)).toEqual({
    expired: [],
    deleted: [],
    disarmed: [],
    parked: [],
  });
  expect(expiryNotes(world)).toHaveLength(1);
});

function behindWorld() {
  const world = fakeWorld();
  addPull(world.state, {
    number: 1,
    headRef: 'factory/issue-1',
    mergeState: 'BEHIND',
  });
  addPull(world.state, {
    number: 2,
    headRef: 'feature',
    mergeState: 'BEHIND',
    labels: [],
  });
  addPull(world.state, {
    number: 3,
    headRef: 'factory/issue-3',
    mergeState: 'BEHIND',
    autoMerge: false,
  });
  addPull(world.state, { number: 4, headRef: 'factory/issue-4' });
  return world;
}

test('updates only armed agent pull requests that fell behind', async () => {
  const world = behindWorld();
  const deps = fakeDeps(world, REAPER);
  expect(await updateBehind(deps, await deps.gh.openPulls())).toEqual([1]);
  expect(world.state.calls).toContain('update-branch #1');
});

test('leaves updating to the merge queue when one exists', async () => {
  const world = behindWorld();
  world.state.queue.enabled = true;
  const deps = fakeDeps(world, REAPER);
  expect(await updateBehind(deps, await deps.gh.openPulls())).toEqual([]);
});

test('disarms auto-merge on open agent PRs only when factory-paused is active and pauses updateBehind', async () => {
  const world = fakeWorld();
  addPull(world.state, {
    number: 51,
    headRef: 'feature/agent-labeled',
    labels: ['agent-generated'],
    autoMerge: true,
    mergeState: 'BEHIND',
  });
  addPull(world.state, {
    number: 52,
    headRef: 'factory/issue-52',
    labels: [],
    autoMerge: true,
  });
  addPull(world.state, {
    number: 53,
    headRef: 'feature/trailer-only',
    body: 'Fixes #53\n\nFactory-Worker: worker@t3code',
    labels: [],
    autoMerge: true,
  });
  addPull(world.state, {
    number: 54,
    headRef: 'human/pr',
    body: 'Manual change',
    labels: [],
    autoMerge: true,
  });
  expect((await reapNow(world)).disarmed).toEqual([]);
  expect(world.state.pulls.get(51)?.autoMerge).toBe(true);

  addIssue(world.state, {
    number: 99,
    title: 'Software factory control',
    labels: ['factory-paused'],
  });
  const pausedDeps = fakeDeps(world, REAPER);
  expect(
    await updateBehind(pausedDeps, await pausedDeps.gh.openPulls())
  ).toEqual([]);
  const report = await reapNow(world);
  expect(report.disarmed).toEqual([51, 52, 53]);
  expect(world.state.pulls.get(51)?.autoMerge).toBe(false);
  expect(world.state.pulls.get(52)?.autoMerge).toBe(false);
  expect(world.state.pulls.get(53)?.autoMerge).toBe(false);
  expect(world.state.pulls.get(54)?.autoMerge).toBe(true);
  const notes = [...world.state.comments.values()].map(
    (comment) => comment.body
  );
  expect(
    notes.filter((body) => body.includes('auto-merge was disarmed'))
  ).toHaveLength(3);
});

test('parks an issue in triage once its lapsed claim count reaches maxExpiredClaims', async () => {
  const world = fakeWorld();
  addIssue(world.state, {
    number: 30,
    title: 'Flaky task',
    labels: ['agent-ready', 'bug'],
  });
  for (let round = 1; round <= 2; round++) {
    const claimed = await next(
      fakeDeps(world, { platform: 'paradev' }),
      'worker'
    );
    expect(claimed.code).toBe(0);
    advance(world.state, 46);
    const report = await reapNow(world);
    expect(report.parked).toEqual([]);
    expect(world.state.issues.get(30)?.labels).toContain('agent-ready');
  }
  const thirdClaim = await next(
    fakeDeps(world, { platform: 'orca' }),
    'worker'
  );
  expect(thirdClaim.code).toBe(0);
  advance(world.state, 46);
  const finalReport = await reapNow(world);
  expect(finalReport.parked).toEqual([30]);
  expect(world.state.issues.get(30)?.labels).toEqual(['bug', 'triage']);
  const issueNotes = [...world.state.comments.values()].filter(
    (comment) =>
      comment.target === 30 &&
      comment.body.includes('expired 3 times (limit 3)')
  );
  expect(issueNotes).toHaveLength(1);
  expect(
    (await next(fakeDeps(world, { platform: 't3code' }), 'worker')).code
  ).toBe(2);
});

test('clears orphaned claimed labels when no lock branch or live claim exists', async () => {
  const world = fakeWorld();
  await claimedIssue(world);
  addIssue(world.state, {
    number: 80,
    title: 'Stuck label',
    labels: ['agent-ready', 'claimed'],
  });
  await reapNow(world);
  expect(world.state.issues.get(80)?.labels).toEqual(['agent-ready']);
  expect(world.state.issues.get(30)?.labels).toContain('claimed');
});
