import { expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { needsBrowser } from './verify-browser-tasks';
import { task } from './verify-shard-fixtures';
import {
  adaptiveShardTarget,
  balanceShards,
  planWarnings,
  validatePlan,
} from './verify-shards';
import { estimateScheduledTask, estimateTask } from './verify-task-estimates';

test('unknown families use a median; unmeasured families reserve 60 seconds and spread across shards', () => {
  expect(
    estimateTask('new#test:spec:9', {
      'a#test:spec:0': 20,
      'b#test:spec:1': 30,
      'c#test:spec:2': 1000,
    })
  ).toEqual({ seconds: 30, durationSource: 'family' });
  const tasks = Array.from({ length: 64 }, (_, i) => ({
    ...task(`new-${i}#unknown`),
    ...estimateTask(`new-${i}#unknown`, {}),
  }));
  const plan = balanceShards(tasks, 16);
  expect(
    plan.shards
      .slice(0, 16)
      .every((s) => s.tasks.length === 4 && s.seconds === 240)
  ).toBe(true);
  expect(planWarnings(plan)).toEqual([]);
});

test('imbalance validation warns about load and unknown concentration', () => {
  const tasks = [
    task('huge-a', 500),
    task('huge-b', 500),
    task('tiny-a'),
    task('tiny-b'),
  ];
  const balanced = balanceShards(tasks, 2);
  const plan = {
    ...balanced,
    shards: balanced.shards.map((shard, index) =>
      index < 2
        ? {
            ...shard,
            tasks: tasks.slice(index * 2, index * 2 + 2),
            seconds: index === 0 ? 1000 : 2,
          }
        : shard
    ),
  };
  validatePlan(plan);
  expect(planWarnings(plan).join(' ')).toContain('max/min exceeds 1.25');
  expect(planWarnings(plan).join(' ')).toContain('more than 20%');
  const unknowns = Array.from({ length: 16 }, (_, i) => ({
    ...task(`unknown-${i}`),
    durationSource: 'fallback' as const,
  }));
  const bad = {
    ...plan,
    shards: plan.shards.map((s) =>
      s.index === 0 ? { ...s, tasks: [...s.tasks, ...unknowns] } : s
    ),
  };
  expect(planWarnings(bad).join(' ')).toContain(
    'Unknown-duration tasks concentrated'
  );
});

test('renderer setup only serves uncached native browser tasks', () => {
  expect(needsBrowser([task('@apps/product-ts#test:release-journeys:1')])).toBe(
    true
  );
  expect(needsBrowser([task('@apps/product-ts#test:contract')])).toBe(false);
  expect(
    needsBrowser([task('@pkgs/ui-testing-bun-webview-server-ts#test')])
  ).toBe(true);
  expect(
    needsBrowser([
      { ...task('@pkgs/ui-testing-bun-webview-server-ts#test'), hit: true },
    ])
  ).toBe(false);
  expect(needsBrowser([task('@apps/product-ts#tc')])).toBe(false);
});

test('an unmeasured spec part is estimated from its own suite before the family', () => {
  const costs = {
    '@libs/chess-root-harness-ts#test:spec:0': 300,
    '@libs/chess-root-harness-ts#test:spec:1': 200,
    '@libs/chess-root-harness-ts#test:spec:2': 250,
    '@libs/runtime-harness-ts#test:spec:0': 8,
    '@libs/runtime-harness-ts#test:spec:1': 10,
    '@libs/runtime-harness-ts#test:spec:2': 12,
    '@libs/runtime-harness-ts#test:spec:3': 9,
  };
  expect(
    estimateScheduledTask('@libs/chess-root-harness-ts#test:spec:9', costs)
  ).toEqual({ seconds: 250, durationSource: 'family' });
  expect(
    estimateScheduledTask('@libs/runtime-harness-ts#test:spec:9', costs)
  ).toEqual({ seconds: 10, durationSource: 'family' });
  expect(
    estimateScheduledTask('@libs/chess-root-harness-ts#test:spec:0', costs)
  ).toEqual({ seconds: 300, durationSource: 'history' });
  expect(estimateScheduledTask('@libs/new-harness#test:spec:0', costs)).toEqual(
    estimateTask('@libs/new-harness#test:spec:0', costs)
  );
  expect(estimateScheduledTask('@libs/new-harness#lint', costs)).toEqual({
    seconds: 60,
    durationSource: 'fallback',
  });
});

const startedShards = (plan: ReturnType<typeof balanceShards>) =>
  plan.shards.filter(
    (shard) => shard.stage === 'verifications' && shard.tasks.length > 0
  );

test('four runners take a corpus that fits their deadline in four shards instead of sixty-four', () => {
  const tasks = Array.from({ length: 24 }, (_, i) => task(`pkg-${i}#test`, 90));
  const started = startedShards(
    balanceShards(tasks, 64, 180, { runners: 4, fillSeconds: 720 })
  );
  expect(started).toHaveLength(4);
  expect(Math.max(...started.map((s) => s.seconds))).toBe(540);
});

test('proof lanes do not widen a small pool beyond what its deadline needs', () => {
  const tasks = [
    ...Array.from({ length: 90 }, (_, i) =>
      task(`@libs/p${i}-harness-ts#verify:models:${i}`, 30)
    ),
    ...Array.from({ length: 20 }, (_, i) => task(`pkg-${i}#test`, 30)),
  ];
  const started = startedShards(
    balanceShards(tasks, 64, 180, { runners: 4, fillSeconds: 720 })
  );
  expect(started).toHaveLength(5);
  expect(Math.max(...started.map((s) => s.seconds))).toBeLessThanOrEqual(720);
});

test('too few runners queue extra shards rather than overfill one past its deadline', () => {
  const tasks = Array.from({ length: 200 }, (_, i) =>
    task(`pkg-${i}#test`, 90)
  );
  const started = startedShards(
    balanceShards(tasks, 64, 180, { runners: 4, fillSeconds: 720 })
  );
  expect(started).toHaveLength(25);
  expect(Math.max(...started.map((s) => s.seconds))).toBeLessThanOrEqual(720);
});

const SIZING = { setupSeconds: 30, setupMultiple: 3, slots: 1 };

test('a shard holds a few times its setup, never less than the longest group, never past its deadline fill', () => {
  assertProperty(
    'verify-adaptive-shard-target',
    fc.property(
      fc.array(fc.integer({ min: 1, max: 900 }), {
        minLength: 1,
        maxLength: 60,
      }),
      fc.integer({ min: 1, max: 120 }),
      fc.integer({ min: 100, max: 2000 }),
      (seconds, setup, fill) => {
        const tasks = seconds.map((s, i) => task(`pkg-${i}#test`, s));
        const target = adaptiveShardTarget(
          tasks,
          { ...SIZING, setupSeconds: setup },
          fill
        );
        expect(target.longestGroupSeconds).toBe(Math.max(...seconds));
        expect(target.uncachedSeconds).toBe(seconds.reduce((a, b) => a + b, 0));
        expect(target.targetSeconds).toBe(
          Math.min(fill, Math.max(3 * setup, Math.max(...seconds)))
        );
      }
    )
  );
});

test('cached tasks size nothing', () => {
  const tasks = [{ ...task('a#test', 500), hit: true }, task('b#test', 40)];
  expect(adaptiveShardTarget(tasks, SIZING)).toEqual({
    targetSeconds: 90,
    uncachedSeconds: 40,
    longestGroupSeconds: 40,
    efficiencySeconds: 90,
  });
});

test('more runners than useful shards start only the shards that shorten the run', () => {
  const tasks = Array.from({ length: 40 }, (_, i) =>
    task(`pkg-${i}#test`, i === 0 ? 132 : 60)
  );
  const target = adaptiveShardTarget(tasks, SIZING, 720);
  expect(target.targetSeconds).toBe(132);
  const started = balanceShards(tasks, 64, target.targetSeconds, {
    runners: 34,
    fillSeconds: 720,
  }).shards.filter(
    (shard) => shard.stage === 'verifications' && shard.tasks.length > 0
  );
  expect(started.length).toBeLessThan(34);
  expect(started.length).toBe(Math.ceil((132 + 39 * 60) / 132));
});
