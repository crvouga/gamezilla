import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { CI_RUN_DEADLINE_SECONDS, taskBudgetSeconds } from './verify-budget';
import { task } from './verify-shard-fixtures';
import { redactSecrets, taskStream } from './verify-shard-stream';
import {
  balanceShards,
  executes,
  planWarnings,
  validatePlan,
} from './verify-shards';
import { publishedTasks, requiredTasks } from './verify-stage-cache';

// regression: github-model-verifications-share-solver-slot
test('cold chess, board and room model verifications use separate runners', () => {
  const tasks = [
    task('@libs/chess-root-harness-ts#verify:models', 16),
    task('@pkgs/chess-board-root-harness-ts#verify:models', 16),
    task('@pkgs/room-root-harness-ts#verify:models', 18),
    ...Array.from({ length: 20 }, (_, i) => task(`pkg-${i}#test`, 30)),
  ];
  const plan = balanceShards(tasks, 16);
  expect(
    plan.shards.filter((shard) =>
      shard.tasks.some((task) => task.taskId.endsWith('#verify:models'))
    )
  ).toHaveLength(3);
});

// regression: verify-opaque-task-failure
test('literal Turbo failure immediately identifies the task, command, elapsed time and stderr', () => {
  const logs: string[] = [];
  const stream = taskStream(
    [task('@libs/example#test')],
    (line) => logs.push(line),
    { now: () => 1000, completed: () => false }
  );
  stream(
    JSON.stringify({
      source: '@libs/example#test',
      text: 'assertion failed: expected 1, received 2',
      level: 'info',
    })
  );
  stream(
    JSON.stringify({
      source: '@libs/example#test',
      text: 'command finished with error, but continuing...',
      level: 'error',
    })
  );
  expect(logs.join('\n')).toContain(
    'FAILED @libs/example#test; command: bun test; elapsed:'
  );
  expect(logs.join('\n')).toContain('assertion failed: expected 1, received 2');
  expect(redactSecrets('secret-value', { TURBO_TOKEN: 'secret-value' })).toBe(
    '[REDACTED]'
  );
});

// regression: verify-ui-fanin-shard-collapse
test('shared builds and literal UI fan-in do not bind parallel tests to one owner', () => {
  const tasks = [
    task('ui-quality-check#build', 8),
    task('@apps/product-ts#tc', 2),
    task('@apps/product-ts#test:spec:0', 100),
    task('@libs/billing#test:spec:0', 100),
    task('@apps/product-ts#prepare:ui-quality', 5, [
      '@apps/product-ts#test:spec:0',
      '@libs/billing#test:spec:0',
    ]),
    task('@apps/product-ts#verify:ui-quality', 60, [
      '@apps/product-ts#prepare:ui-quality',
      '@apps/product-ts#tc',
      'ui-quality-check#build',
    ]),
  ];
  const plan = balanceShards(tasks, 2);
  expect(plan.shards.slice(0, 2).map((s) => s.seconds)).toEqual([102, 100]);
  expect(
    present(plan.shards[2], 'plan.shards[2]').tasks.map((t) => t.taskId)
  ).toEqual(['ui-quality-check#build']);
  expect(present(plan.shards[3], 'plan.shards[3]').tasks).toHaveLength(2);
  expect(
    requiredTasks(plan, present(plan.shards[3], 'plan.shards[3]').tasks)
      .map((t) => t.taskId)
      .sort()
  ).toEqual(
    tasks
      .slice(0, 5)
      .map((t) => t.taskId)
      .sort()
  );
  expect(
    publishedTasks(plan, present(plan.shards[2], 'plan.shards[2]')).map(
      (t) => t.taskId
    )
  ).toEqual(['ui-quality-check#build']);
  expect(planWarnings(plan)).toEqual([]);
  const wrong = {
    ...plan,
    shards: plan.shards.map((s) =>
      s.index === 3 ? { ...s, stage: 'verifications' as const } : s
    ),
  };
  expect(() => validatePlan(wrong)).toThrow('Cross-shard dependency');
});

// regression: verify-dedicated-solver-balance-warning
test('dedicated solver runners are not a pack imbalance', () => {
  const solvers = [
    task('@apps/product-ts#test:contract', 86),
    task('@pkgs/matchmaking-root-harness-ts#verify:models', 9),
    ...Array.from({ length: 10 }, (_, index) => ({
      ...task(`@libs/chess-root-harness-ts#verify:models:${index}`, 16),
      durationSource: 'family' as const,
    })),
  ];
  const packed = Array.from({ length: 144 }, (_, index) => ({
    ...task(`pkg-${index}#test`, 5),
    durationSource: 'fallback' as const,
  }));
  const plan = balanceShards([...solvers, ...packed], 40, 60);
  const pack = plan.shards.filter(
    (shard) =>
      shard.stage === 'verifications' &&
      executes(shard) &&
      shard.tasks.some((item) => item.taskId.startsWith('pkg-'))
  );
  expect(pack.map((shard) => shard.seconds)).toEqual(Array(12).fill(60));
  expect(planWarnings(plan)).toEqual([]);
  validatePlan(plan);
});

// regression: verify-cold-corpus-overfills-forty-shards
test('a cold corpus stays bounded at both forty and sixty-four runners', () => {
  const solvers = [
    task('@apps/product-ts#test:contract', 86),
    ...Array.from({ length: 26 }, (_, index) =>
      task(`@libs/pkg-${index}#verify:models`, 12)
    ),
  ];
  const packed = Array.from({ length: 839 }, (_, index) =>
    task(`pkg-${index}#test`, 6)
  );
  const heaviest = (count: number) => {
    const tasks = [...solvers, ...packed];
    const plan = balanceShards(tasks, count, 60);
    validatePlan(plan);
    expect(
      plan.shards
        .flatMap((shard) => shard.tasks.map((item) => item.taskId))
        .sort()
    ).toEqual(tasks.map((item) => item.taskId).sort());
    const bins = plan.shards.filter(
      (shard) =>
        shard.stage === 'verifications' &&
        executes(shard) &&
        shard.tasks.some((item) => item.taskId.startsWith('pkg-'))
    );
    return Math.max(...bins.map((shard) => shard.seconds));
  };
  const total = [...solvers, ...packed].reduce(
    (sum, item) => sum + item.seconds,
    0
  );
  for (const runners of [40, 64]) {
    const largest = heaviest(runners);
    expect(largest).toBeLessThanOrEqual(Math.ceil(total / runners) + 6);
    expect(largest).toBeLessThanOrEqual(CI_RUN_DEADLINE_SECONDS);
  }
});

test('progress and live timeouts use virtual time and completed artifacts, never stdout silence', () => {
  let now = 0;
  let completed = false;
  const logs: string[] = [];
  const stream = taskStream([task('slow')], (line) => logs.push(line), {
    now: () => now,
    completed: () => completed,
    env: { ...process.env, VERIFY_TIME_LIMITS: 'on' },
  });
  stream(
    JSON.stringify({
      source: 'slow',
      text: 'cache miss, executing 0123456789abcdef',
      level: 'info',
    })
  );
  now = 30000;
  stream.heartbeat();
  expect(logs.join(' ')).toContain('START slow');
  expect(logs.join(' ')).toContain('slow 30s');
  expect(stream.tick()).toEqual([]);
  // regression: randomized-budget-tests-inherit-nightly
  now =
    taskBudgetSeconds('slow', true, {
      ...process.env,
      VERIFY_TIME_LIMITS: 'on',
    }) *
      1000 +
    1;
  expect(stream.tick()).toEqual(['slow']);
  expect(logs.join(' ')).toContain('TIMEOUT slow');
  completed = true;
  expect(stream.tick()).toEqual([]);
  expect(logs.join(' ')).toContain('COMPLETE slow');
  now += 1000000;
  expect(stream.tick()).toEqual([]);
});

// regression: verify-shard-width-counts-oversized-group
test('a task longer than the shard target starts no runner for a few seconds of work', () => {
  const plan = balanceShards(
    [
      task('@apps/product-ts#test:contract', 86),
      task('@libs/chess-root-harness-ts#verify:models', 35),
      task(
        '@apps/synthetic-population-worker-ts#verify:synthetic-population',
        133
      ),
      task('@libs/chess-root-harness-ts#test:spec:33', 97),
      task('@libs/tools-harness-ts#test', 15),
      task('@libs/tools-harness-ts#verify:root-lint', 9),
      task('@libs/tools-harness-ts#verify:secrets', 1),
      task('@libs/tools-harness-ts#ci:spec-ownership', 1),
    ],
    40,
    60
  );
  const started = plan.shards.filter(
    (shard) => shard.stage === 'verifications' && executes(shard)
  );
  expect(
    started.map((shard) => shard.tasks.map((item) => item.taskId))
  ).toEqual([
    ['@apps/product-ts#test:contract'],
    ['@libs/chess-root-harness-ts#verify:models'],
    ['@apps/synthetic-population-worker-ts#verify:synthetic-population'],
    ['@libs/chess-root-harness-ts#test:spec:33'],
    [
      '@libs/tools-harness-ts#test',
      '@libs/tools-harness-ts#verify:root-lint',
      '@libs/tools-harness-ts#ci:spec-ownership',
      '@libs/tools-harness-ts#verify:secrets',
    ],
  ]);
  expect(started.map((shard) => shard.seconds)).toEqual([86, 35, 133, 97, 26]);
  validatePlan(plan);
});

// regression: solver-timeout-ends-unrelated-tasks
test('a narrowed plan leaves each uncached solver group alone on its runner', () => {
  const plan = balanceShards(
    [
      task('@libs/chess-root-harness-ts#verify:models', 5),
      task('@libs/chess-root-harness-ts#verify:models:7', 5),
      task('@libs/profile-harness-ts#verify:models:2:8', 5),
      task('@apps/product-ts#test:contract', 5),
      ...Array.from({ length: 6 }, (_, i) =>
        task(`@libs/chess-root-harness-ts#test:spec:${i}`, 50)
      ),
      { ...task('cached#tc', 30), hit: true },
    ],
    16,
    120
  );
  const started = plan.shards.filter(executes);
  expect(started).toHaveLength(7);
  const solverShards = started.filter((shard) =>
    shard.tasks.some(
      (item) =>
        /#verify:models(?::\d+){0,2}$/.test(item.taskId) ||
        item.taskId === '@apps/product-ts#test:contract'
    )
  );
  expect(solverShards).toHaveLength(4);
  expect(solverShards.every((shard) => shard.tasks.length === 1)).toBe(true);
  expect(plan.shards).toEqual(
    balanceShards([...plan.tasks].reverse(), 16, 120).shards
  );
  validatePlan(plan);
  const crowded = balanceShards(
    [
      task('a#verify:models', 5),
      task('b#verify:models', 5),
      task('pkg#test', 5),
    ],
    2,
    120
  );
  expect(crowded.shards.filter(executes)).toHaveLength(2);
  validatePlan(crowded);
});

// regression: verify-failed-task-reported-as-timeout
test('a task whose script exited non-zero is over, not "running" until its budget', () => {
  let now = 0;
  const logs: string[] = [];
  const stream = taskStream(
    [task('@libs/tools-harness-ts#ci:x')],
    (l) => logs.push(l),
    {
      now: () => now,
      completed: () => false,
    }
  );
  const send = (text: string, level = 'info') =>
    stream(
      JSON.stringify({ source: '@libs/tools-harness-ts#ci:x', text, level })
    );
  send('cache miss, executing 0123456789abcdef');
  now = 40;
  send('spec ownership verification failed: ...');
  send('error: script "ci:x" exited with code 1');
  now = 1_000_000;
  expect(stream.tick()).toEqual([]);
  expect(logs.join('\n')).not.toContain('TIMEOUT');
  expect(stream.snapshot().running).toEqual([]);
  expect(stream.snapshot().failed.map((failed) => failed.taskId)).toEqual([
    '@libs/tools-harness-ts#ci:x',
  ]);
});
