import { expect, test } from 'bun:test';
import { partitionPrTasks } from './turbo-ci-plan';

test('the product type check and slow suites get separate runners before lighter harness tests', () => {
  const heavy = [
    '@apps/product-ts#tc',
    '@libs/profile-harness-ts#test',
    '@libs/friends-harness-ts#test',
    '@libs/hearts-harness-ts#test',
    '@libs/tools-harness-ts#test',
  ];
  const tasks = [
    ...heavy,
    '@libs/account-privacy-harness-ts#test',
    '@libs/billing-harness-ts#test',
  ].map((taskId) => ({
    taskId,
    hash: taskId,
    command: 'bun run',
    directory: 'libs/x',
    dependencies: [],
  }));
  const shards = heavy.map((_, i) =>
    partitionPrTasks(tasks, { index: i + 1, total: heavy.length }, {})
  );
  for (const shard of shards)
    expect(shard.filter((task) => heavy.includes(task.taskId))).toHaveLength(1);
  expect(shards.flat()).toHaveLength(tasks.length);
});

test('a workspace lint cache miss spreads expensive checks and the remaining lint work', () => {
  const expensive = [
    '@apps/product-ts#lint',
    '@libs/game-session-shared-ts#lint',
    '@libs/game-session-client-ts#lint',
    '@libs/game-matchmaking-client-ts#lint',
    '@libs/game-puzzle-client-ts#lint',
  ];
  const tasks = [
    ...expensive,
    ...Array.from(
      { length: 13 },
      (_, i) => '@libs/ui-' + String(i) + '-client-ts#lint'
    ),
    '@libs/chess-root-harness-ts#test',
    '@apps/product-ts#tc',
  ].map((taskId) => ({
    taskId,
    hash: taskId,
    command: 'bun run',
    directory: 'libs/x',
    dependencies: [],
  }));
  const shards = expensive.map((_, i) =>
    partitionPrTasks(
      tasks,
      { index: i + 1, total: expensive.length },
      {
        '@apps/product-ts#lint': 50,
        '@libs/game-session-shared-ts#lint': 6,
      }
    )
  );
  for (const shard of shards) {
    expect(
      shard.filter((task) => expensive.includes(task.taskId))
    ).toHaveLength(1);
    const lintCount = shard.filter((task) =>
      task.taskId.endsWith('#lint')
    ).length;
    expect([3, 4]).toContain(lintCount);
  }
  expect(
    shards
      .flat()
      .map((task) => task.taskId)
      .sort()
  ).toEqual(tasks.map((task) => task.taskId).sort());
});

test('the shared build is scheduled as one job before long suites take the remaining runners', () => {
  const build = '@apps/product-ts#build';
  const tasks = [
    '@apps/product-ts#verify:bundle-budget',
    '@apps/product-ts#verify:worker-bundle',
    '@apps/product-ts#verify:worker-retirement',
    '@libs/chess-root-harness-ts#test',
    '@libs/profile-harness-ts#test',
    '@libs/hearts-harness-ts#test',
  ].map((taskId) => ({
    taskId,
    hash: taskId,
    command: 'bun run',
    directory: 'libs/x',
    dependencies: taskId.includes('#verify:') ? [build] : [],
  }));
  const plan = (input: typeof tasks) =>
    [1, 2, 3, 4].map((index) =>
      partitionPrTasks(input, { index, total: 4 }, { [build]: 22 })
    );
  const shards = plan(tasks);
  expect(shards).toEqual(plan([...tasks].reverse()));
  expect(shards[1]).toEqual(tasks.slice(0, 3));
  expect(shards.map((shard) => shard.length)).toEqual([1, 3, 1, 1]);
});
