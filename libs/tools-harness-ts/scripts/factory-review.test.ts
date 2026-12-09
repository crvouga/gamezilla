import { expect, test } from 'bun:test';
import {
  arrayOf,
  checked,
  isSafeInteger,
  isString,
  objectOf,
} from './checked-shape';
import { runFactory } from './factory';
import { type FactoryConfig, parseFactoryConfig } from './factory-config';
import { type FakeWorld, fakeDeps, fakeWorld } from './factory-fake';
import { TEST_CONFIG } from './factory-fake-config';
import { addComment, addIssue, addPull } from './factory-fake-state';
import { review } from './factory-review';
import { scopeViolations } from './factory-scope';

const REVIEWER_CONFIG = parseFactoryConfig(
  JSON.stringify({
    ...TEST_CONFIG,
    roles: {
      worker: ['builder-bot'],
      planner: ['planner-bot'],
      reviewer: ['reviewer-codex'],
    },
    reviewers: [
      { login: 'reviewer-codex', platform: 'paradev', vendor: 'openai' },
    ],
  }),
  'reviewer config'
);

function builderBody(extra = ''): string {
  return [
    'Fixes #30',
    extra,
    'Factory-Worker: builder-bot@t3code',
    'Factory-Platform: t3code',
    'Factory-CLI: claude',
    'Factory-Model: claude-sonnet-4-6',
    'Factory-Vendor: anthropic',
  ]
    .filter(Boolean)
    .join('\n');
}

function seedTier2Pull(world: FakeWorld, number = 41) {
  addIssue(world.state, {
    number: 30,
    title: 'Require verified session token',
    body: 'Acceptance criteria: reject expired tokens cleanly.',
    labels: ['agent-ready'],
  });
  addPull(world.state, {
    number,
    title: 'Session expiry check',
    author: 'builder-bot',
    headRef: 'factory/issue-30',
    headSha: `sha-${String(number)}`,
    body: builderBody('BUILDER SECRET THOUGHT: do not leak this rationale'),
    labels: ['agent-generated'],
  });
  world.state.pullFiles.set(number, ['libs/auth-server-ts/src/session.ts']);
  world.state.pullDiffs.set(
    number,
    'diff --git a/libs/auth-server-ts/src/session.ts b/libs/auth-server-ts/src/session.ts\n+if (expired) return null;'
  );
  addComment(world.state, number, {
    author: 'builder-bot',
    body: 'BUILDER COMMENT: internal reasoning only',
  });
}

function reviewerDeps(
  world: FakeWorld,
  overrides: Parameters<typeof fakeDeps>[1] = {}
) {
  return fakeDeps(world, {
    config: REVIEWER_CONFIG,
    login: 'reviewer-codex',
    platform: 'paradev',
    cli: 'codex',
    model: 'gpt-5.4-codex',
    vendor: 'openai',
    ...overrides,
  });
}

test('rejects review when paused, unconfigured, wrong role, metered, or disallowed platform', async () => {
  const world = fakeWorld();
  seedTier2Pull(world);

  expect(
    (await review(reviewerDeps(world, { config: TEST_CONFIG }))).message
  ).toContain('no independent reviewers');
  expect(
    (await review(reviewerDeps(world, { login: 'alice' }))).message
  ).toContain('scoped roles.reviewer');
  expect(
    (await review(reviewerDeps(world, { meteredEnvKeys: ['OPENAI_API_KEY'] })))
      .message
  ).toContain('subscription-only');
  expect(
    (
      await review(
        reviewerDeps(world, {
          platform: 'cursor-automations',
        })
      )
    ).message
  ).toContain('flagged');

  addIssue(world.state, {
    number: 99,
    title: 'control',
    labels: ['factory-paused'],
  });
  const pausedBundle = await review(reviewerDeps(world));
  expect(pausedBundle.code).toBe(2);
  expect(pausedBundle.data['paused']).toBe(true);
  const pausedSubmit = await review(reviewerDeps(world), {
    pull: 41,
    decision: 'approve',
    comment: 'looks good',
  });
  expect(pausedSubmit.code).toBe(1);
  expect(pausedSubmit.data['paused']).toBe(true);
});

function multiReviewerConfig(): FactoryConfig {
  return parseFactoryConfig(
    JSON.stringify({
      ...TEST_CONFIG,
      roles: {
        worker: ['builder-bot'],
        planner: [],
        reviewer: ['builder-bot', 'reviewer-same-plat', 'reviewer-same-vendor'],
      },
      reviewers: [
        { login: 'builder-bot', platform: 'paradev', vendor: 'openai' },
        { login: 'reviewer-same-plat', platform: 't3code', vendor: 'openai' },
        {
          login: 'reviewer-same-vendor',
          platform: 'orca',
          vendor: 'anthropic',
        },
      ],
    }),
    'multi reviewer'
  );
}

async function expectIndependenceFailure(
  world: FakeWorld,
  depsOptions: Parameters<typeof fakeDeps>[1],
  expectedMessage: string
) {
  const outcome = await review(fakeDeps(world, depsOptions), { pull: 41 });
  expect(outcome.code).toBe(1);
  expect(outcome.message).toContain(expectedMessage);
}

test('enforces cross-author, cross-platform, and cross-vendor independence', async () => {
  const config = multiReviewerConfig();
  const world = fakeWorld();
  seedTier2Pull(world);

  await expectIndependenceFailure(
    world,
    {
      config,
      login: 'builder-bot',
      platform: 'paradev',
      cli: 'codex',
      model: 'gpt-5',
      vendor: 'openai',
    },
    'cannot review their own'
  );
  await expectIndependenceFailure(
    world,
    {
      config,
      login: 'reviewer-same-plat',
      platform: 't3code',
      cli: 'codex',
      model: 'gpt-5',
      vendor: 'openai',
    },
    'cross-platform independence'
  );
  await expectIndependenceFailure(
    world,
    {
      config,
      login: 'reviewer-same-vendor',
      platform: 'orca',
      cli: 'claude',
      model: 'claude-sonnet-4-6',
      vendor: 'anthropic',
    },
    'cross-vendor independence'
  );
});

test('builds a strict spec-and-diff-only bundle prioritizing Tier 2 PRs without builder body or comments', async () => {
  const world = fakeWorld();
  addIssue(world.state, { number: 20, title: 'General fix', body: 'Spec 20' });
  addPull(world.state, {
    number: 40,
    author: 'builder-bot',
    headRef: 'factory/issue-20',
    headSha: 'sha-40',
    body: 'Fixes #20\nFactory-Worker: b@t3code\nFactory-Platform: t3code\nFactory-Vendor: anthropic',
  });
  world.state.pullFiles.set(40, ['libs/chess-client-ts/src/move.ts']);
  world.state.pullDiffs.set(40, 'diff --git a/move.ts b/move.ts');
  seedTier2Pull(world, 41);

  const outcome = await review(reviewerDeps(world));
  expect(outcome.code).toBe(0);
  expect(outcome.data['isolation']).toBe('spec-and-diff-only');
  const pullData = checked(
    objectOf({ number: isSafeInteger, tier2Paths: arrayOf(isString) }),
    outcome.data['pull'],
    'pull bundle'
  );
  expect(pullData.number).toBe(41);
  expect(pullData.tier2Paths).toEqual(['libs/auth-server-ts/src/session.ts']);
  const serialized = JSON.stringify(outcome.data);
  expect(serialized).toContain('reject expired tokens cleanly');
  expect(serialized).toContain('if (expired) return null');
  expect(serialized).not.toContain('BUILDER SECRET THOUGHT');
  expect(serialized).not.toContain('BUILDER COMMENT');
});

test('refuses approving Tier 1 paths while allowing request-changes', async () => {
  const world = fakeWorld();
  addIssue(world.state, {
    number: 31,
    title: 'Touch workflow',
    body: 'Spec 31',
  });
  addPull(world.state, {
    number: 42,
    author: 'builder-bot',
    headRef: 'factory/issue-31',
    headSha: 'sha-42',
    body: builderBody(),
  });
  world.state.pullFiles.set(42, ['.github/workflows/deploy.yml']);

  const approveTier1 = await review(reviewerDeps(world), {
    pull: 42,
    decision: 'approve',
    comment: 'attempting tier1 approve',
  });
  expect(approveTier1.code).toBe(1);
  expect(approveTier1.message).toContain('Tier 1');

  const requestChangesTier1 = await review(reviewerDeps(world), {
    pull: 42,
    decision: 'request-changes',
    comment: 'Tier 1 requires human review',
  });
  expect(requestChangesTier1.code).toBe(0);
});

test('passes scopeViolations after cross-vendor Tier 2 approval and skips already-reviewed headSha', async () => {
  const world = fakeWorld();
  seedTier2Pull(world, 41);
  const approveOutcome = await runFactory(
    [
      'review',
      '41',
      '--decision',
      'approve',
      '--comment',
      'Verified expired session check matches acceptance criteria.',
      '--platform',
      'paradev',
      '--cli',
      'codex',
      '--model',
      'gpt-5.4-codex',
    ],
    () => reviewerDeps(world)
  );
  expect(approveOutcome.code).toBe(0);

  const submittedReviews = world.state.reviews.get(41) ?? [];
  expect(submittedReviews).toHaveLength(1);
  expect(submittedReviews[0]?.body).toContain(
    'Factory-Reviewer-Platform: paradev'
  );
  expect(submittedReviews[0]?.body).toContain(
    'Factory-Reviewer-Vendor: openai'
  );

  const pull41 = world.state.pulls.get(41);
  expect(
    scopeViolations(REVIEWER_CONFIG, {
      labels: pull41?.labels ?? [],
      headRef: pull41?.headRef ?? '',
      headSha: pull41?.headSha ?? '',
      author: pull41?.author ?? '',
      body: pull41?.body ?? '',
      changedPaths: world.state.pullFiles.get(41) ?? [],
      reviews: submittedReviews.map((entry) => ({
        state: entry.state,
        commitId: entry.commitId,
        author: entry.author,
        isBot: false,
        body: entry.body,
      })),
    })
  ).toEqual([]);

  const skippedReviewed = await review(reviewerDeps(world), {});
  expect(skippedReviewed.code).toBe(2);
  expect(skippedReviewed.data['idle']).toBe(true);
});
