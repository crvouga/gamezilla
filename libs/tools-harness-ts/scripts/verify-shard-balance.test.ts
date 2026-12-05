import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { task } from './verify-shard-fixtures';
import {
  balanceShards,
  executes,
  planWarnings,
  type VerifyShard,
  type VerifyTask,
  validatePlan,
  validateShardResult,
} from './verify-shards';

function sortedTaskIds(tasks: readonly VerifyTask[]): string[] {
  return tasks.map((item) => item.taskId).sort();
}

function shardTaskIds(shards: readonly VerifyShard[]): string[] {
  return sortedTaskIds(shards.flatMap((shard) => shard.tasks));
}

function unhitCount(shard: VerifyShard): number {
  return shard.tasks.filter((item) => !item.hit).length;
}

test('uncached solver groups spread evenly regardless of estimates and discovery order', () => {
  assertProperty(
    'verify-solver-shards',
    fc.property(
      fc.array(fc.integer({ min: 1, max: 1000 }), {
        minLength: 1,
        maxLength: 11,
      }),
      fc.integer({ min: 1, max: 16 }),
      (durations, count) => {
        const tasks = durations.map((seconds, i) =>
          task(`pkg-${i}#verify:models`, seconds)
        );
        tasks.push({ ...task('cached#verify:models'), hit: true });
        const plan = balanceShards(tasks, count);
        const sizes = plan.shards.slice(0, count).map(unhitCount);
        expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
        expect(plan.shards).toEqual(
          balanceShards([...tasks].reverse(), count).shards
        );
        validatePlan(plan);
      }
    )
  );
});

test('LPT preserves every input exactly once and is independent of discovery order', () => {
  assertProperty(
    'verify-balanced-partition',
    fc.property(
      fc.array(fc.integer({ min: 1, max: 1000 }), {
        minLength: 1,
        maxLength: 600,
      }),
      fc.integer({ min: 1, max: 64 }),
      (durations, count) => {
        const tasks = durations.map((seconds, index) =>
          task(`package-${index}#test`, seconds)
        );
        const first = balanceShards(tasks, count);
        const second = balanceShards([...tasks].reverse(), count);
        expect(first.shards).toEqual(second.shards);
        expect(shardTaskIds(first.shards)).toEqual(sortedTaskIds(tasks));
        expect(() => validatePlan(first)).not.toThrow();
      }
    )
  );
});

test('producer chains share one shard without duplicating independent verifications', () => {
  const plan = balanceShards(
    [task('build', 10), task('offline', 1, ['build']), task('other', 11)],
    2
  );
  expect(present(plan.shards[0], 'plan.shards[0]').seconds).toBe(11);
  expect(present(plan.shards[1], 'plan.shards[1]').seconds).toBe(11);
  expect(
    present(
      plan.shards.find((shard) =>
        shard.tasks.some((task) => task.taskId === 'build')
      ),
      "plan.shards.find((shard) => shard.tasks.some((task) => task.taskId === 'build') "
    ).tasks
  ).toHaveLength(2);
});

test('verdict rejects omissions, duplicates, changed hashes, failed and cancelled tasks', () => {
  const plan = balanceShards([task('one'), task('two')], 1);
  const shard = present(plan.shards[0], 'plan.shards[0]');
  const passed = shard.tasks.map((task) => ({ ...task, passed: true }));
  expect(() => validateShardResult(shard, passed)).not.toThrow();
  for (const result of [
    passed.slice(1),
    [...passed, present(passed[0], 'passed[0]')],
    [
      { ...present(passed[0], 'passed[0]'), hash: 'wrong' },
      present(passed[1], 'passed[1]'),
    ],
    [
      { ...present(passed[0], 'passed[0]'), passed: false },
      present(passed[1], 'passed[1]'),
    ],
  ])
    expect(() => validateShardResult(shard, result)).toThrow();
});

test('highly skewed durations balance by cost rather than count', () => {
  const tasks = [
    ...Array.from({ length: 16 }, (_, i) => task(`heavy-${i}`, 100)),
    ...Array.from({ length: 640 }, (_, i) => task(`small-${i}`, 1)),
  ];
  const verifications = balanceShards(tasks, 16).shards.slice(0, 16);
  expect(verifications.every((s) => s.seconds === 140)).toBe(true);
});

test('cached tasks have zero execution weight and do not collapse into the first shard', () => {
  const tasks = [
    task('expensive', 100),
    task('cheap', 100),
    ...Array.from({ length: 20 }, (_, i) => ({
      ...task(`cached-${i}`, 1000),
      hit: true,
      source: 'REMOTE' as const,
    })),
  ];
  const verifications = balanceShards(tasks, 2).shards.slice(0, 2);
  expect(verifications.map((s) => s.seconds)).toEqual([100, 100]);
  expect(verifications.map((s) => s.tasks.length)).toEqual([11, 11]);
});

test('shared generated artifacts get a prerequisite owner instead of binding every consumer', () => {
  const tasks = [
    task('generate', 10),
    ...Array.from({ length: 16 }, (_, i) =>
      task(`consumer-${i}`, 100, ['generate'])
    ),
  ];
  const plan = balanceShards(tasks, 16);
  expect(
    plan.shards
      .slice(0, 16)
      .every((shard) => shard.seconds === 100 && shard.tasks.length === 1)
  ).toBe(true);
  expect(
    present(plan.shards[16], 'plan.shards[16]').tasks.map((task) => task.taskId)
  ).toEqual(['generate']);
  expect(plan.shards).toEqual(balanceShards([...tasks].reverse(), 16).shards);
});

test('a shard target starts only the runners the uncached work needs', () => {
  const cached = Array.from({ length: 500 }, (_, i) => ({
    ...task(`cached-${i}#tc`, 30),
    hit: true,
    source: 'REMOTE' as const,
  }));
  const misses = Array.from({ length: 6 }, (_, i) =>
    task(`leaf-${i}#test`, 50)
  );
  const plan = balanceShards([...cached, ...misses], 32, 120);
  const started = plan.shards.filter(
    (shard) => shard.stage === 'verifications' && executes(shard)
  );
  expect(started.map((shard) => shard.index)).toEqual([0, 1, 2]);
  expect(started.map((shard) => shard.seconds)).toEqual([100, 100, 100]);
  expect(plan.shards).toHaveLength(34);
  expect(
    plan.shards.slice(3, 32).every((shard) => shard.tasks.length === 0)
  ).toBe(true);
  expect(planWarnings(plan)).toEqual([]);
  validatePlan(plan);
});

test('a fully cached plan starts no shard, and a cold corpus uses every one', () => {
  const tasks = Array.from({ length: 200 }, (_, i) =>
    task(`pkg-${i}#test`, 90)
  );
  const cached = balanceShards(
    tasks.map((item) => ({ ...item, hit: true, source: 'REMOTE' as const })),
    32,
    120
  );
  expect(cached.shards.filter(executes)).toEqual([]);
  expect(present(cached.shards[0], 'cached.shards[0]').tasks).toHaveLength(200);
  expect(planWarnings(cached)).toEqual([]);
  const cold = balanceShards(tasks, 32, 120);
  expect(cold.shards.slice(0, 32).every(executes)).toBe(true);
});

test('a narrowed plan keeps every task exactly once in any discovery order', () => {
  assertProperty(
    'verify-narrowed-partition',
    fc.property(
      fc.array(
        fc.record({
          seconds: fc.integer({ min: 1, max: 600 }),
          hit: fc.boolean(),
        }),
        { minLength: 1, maxLength: 300 }
      ),
      fc.integer({ min: 1, max: 64 }),
      fc.integer({ min: 1, max: 900 }),
      (specs, count, target) => {
        const tasks = specs.map(({ seconds, hit }, index) => ({
          ...task(`package-${index}#test`, seconds),
          hit,
        }));
        const plan = balanceShards(tasks, count, target);
        expect(plan.shards).toEqual(
          balanceShards([...tasks].reverse(), count, target).shards
        );
        expect(shardTaskIds(plan.shards)).toEqual(sortedTaskIds(tasks));
        validatePlan(plan);
        const work = tasks.reduce(
          (sum, item) => sum + (item.hit ? 0 : item.seconds),
          0
        );
        expect(plan.shards.filter(executes).length).toBeLessThanOrEqual(
          Math.min(count, Math.max(1, Math.ceil(work / target)))
        );
      }
    )
  );
});

test('a plan never starts more shards than the runners that can take them, and loses no task', () => {
  assertProperty(
    'verify-runner-cap',
    fc.property(
      fc.array(fc.integer({ min: 1, max: 600 }), {
        minLength: 1,
        maxLength: 80,
      }),
      fc.integer({ min: 1, max: 64 }),
      fc.integer({ min: 1, max: 64 }),
      (seconds, count, runners) => {
        const tasks = seconds.map((s, i) => task(`pkg-${i}#test`, s));
        const plan = balanceShards(tasks, count, 180, {
          runners,
          fillSeconds: 720,
        });
        const started = plan.shards.filter(
          (shard) => shard.stage === 'verifications' && shard.tasks.length > 0
        );
        if (started.length > Math.min(count, runners))
          expect(
            balanceShards(tasks, count, 720).shards.filter(
              (shard) =>
                shard.stage === 'verifications' && shard.tasks.length > 0
            ).length
          ).toBeGreaterThan(runners);
        expect(
          shardTaskIds(
            plan.shards.filter((shard) => shard.stage === 'verifications')
          )
        ).toEqual(sortedTaskIds(tasks));
        expect(
          plan.shards.find((shard) => shard.stage === 'prerequisites')?.index
        ).toBe(count);
      }
    )
  );
});
