import { describe, expect, spyOn, test } from 'bun:test';
import { join } from 'node:path';
import { parsePrShard, partitionPrTasks, planOrNull } from './turbo-ci-plan';
import {
  type DryRunTask,
  projectTurboDryRun,
} from './turbo-dry-run-projection';

const ROOT = join(import.meta.dirname, '../../..');

function fixtureDryRun() {
  const dryRunJson = JSON.stringify({
    tasks: [
      {
        taskId: '@libs/tools-harness-ts#tc',
        hash: 'h1',
        command: 'bun run tc',
        directory: 'libs/tools-harness-ts',
        dependencies: [],
        inputs: { 'scripts/a.ts': '1' },
        cache: { status: 'MISS' },
      },
      {
        taskId: '@libs/tools-harness-ts#lint',
        hash: 'h2',
        command: 'bun run lint',
        directory: 'libs/tools-harness-ts',
        dependencies: [],
        inputs: { 'scripts/a.ts': '1' },
        cache: { status: 'MISS' },
      },
      {
        taskId: '@apps/product-ts#tc',
        hash: 'h3',
        command: 'bun run tc',
        directory: 'apps/product-ts',
        dependencies: [],
        inputs: { 'src/a.ts': '1' },
        cache: { status: 'MISS' },
      },
      {
        taskId: '@pkgs/ui-testing-bun-webview-server-ts#test',
        hash: 'h4',
        command: 'bun test',
        directory: 'pkgs/ui-testing-bun-webview-server-ts',
        dependencies: [],
        inputs: { 'src/v.ts': '1' },
        cache: { status: 'MISS' },
      },
    ],
    globalCacheInputs: { files: { 'tsconfig.base.json': 'h' } },
  });
  return {
    ...projectTurboDryRun([dryRunJson], ['tsconfig.base.json']),
    outputBytes: dryRunJson.length,
  };
}

describe('turbo-ci-plan honest PR planning', () => {
  test('never drops uncached PR tasks for compute budget and warns on structural deferrals', async () => {
    const writes: string[] = [];
    const spy = spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      writes.push(String(chunk));
      return true;
    });
    try {
      const plan = await planOrNull({
        runArgs: ['run', 'verify:ci'],
        cache: 'local:rw',
        env: {},
        changes: [{ path: 'tsconfig.base.json', deleted: false }],
        root: ROOT,
        captureDryRun: fixtureDryRun,
      });
      expect(plan?.toExecute.map((t) => t.taskId)).toEqual([
        '@libs/tools-harness-ts#tc',
        '@libs/tools-harness-ts#lint',
        '@apps/product-ts#tc',
      ]);
      const output = writes.join('');
      expect(output).not.toContain('outside PR compute budget');
      expect(output).toContain('::warning::');
      expect(output).toContain('@pkgs/ui-testing-bun-webview-server-ts#test');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('turbo-ci-plan PR sharding', () => {
  test('parsePrShard parses valid specs, returns null when unset, and throws on invalid input', () => {
    expect(parsePrShard(undefined)).toBe(null);
    expect(parsePrShard('   ')).toBe(null);
    expect(parsePrShard('2/4')).toEqual({ index: 2, total: 4 });
    expect(() => parsePrShard('0/2')).toThrow('VERIFY_PR_SHARD');
    expect(() => parsePrShard('3/2')).toThrow('exceeds total');
    expect(() => parsePrShard('bad')).toThrow('VERIFY_PR_SHARD');
  });

  test('partitionPrTasks distributes tasks by LPT load without overlap or omission', () => {
    const tasks: DryRunTask[] = ['a', 'b', 'c', 'd'].map((name) => ({
      taskId: `@libs/${name}#test`,
      hash: name,
      command: 'bun test',
      directory: `libs/${name}`,
      dependencies: [],
    }));
    const costs = {
      '@libs/a#test': 40,
      '@libs/b#test': 32,
      '@libs/c#test': 24,
      '@libs/d#test': 20,
    };
    const s1 = partitionPrTasks(tasks, { index: 1, total: 2 }, costs).map(
      (t) => t.taskId
    );
    const s2 = partitionPrTasks(tasks, { index: 2, total: 2 }, costs).map(
      (t) => t.taskId
    );
    expect(s1).toEqual(['@libs/a#test', '@libs/d#test']);
    expect(s2).toEqual(['@libs/b#test', '@libs/c#test']);
    expect([...s1, ...s2].sort()).toEqual(tasks.map((t) => t.taskId).sort());
  });
});

describe('turbo-ci-plan unmeasured task costs', () => {
  test('partitionPrTasks weights unmeasured tc tasks above lint tasks across shards', () => {
    const tasks: DryRunTask[] = [
      '@libs/a#lint',
      '@libs/b#tc',
      '@libs/c#lint',
      '@libs/d#tc',
    ].map((taskId) => ({
      taskId,
      hash: taskId,
      command: 'bun run',
      directory: 'libs/x',
      dependencies: [],
    }));
    const s1 = partitionPrTasks(tasks, { index: 1, total: 2 }, {}).map(
      (t) => t.taskId
    );
    const s2 = partitionPrTasks(tasks, { index: 2, total: 2 }, {}).map(
      (t) => t.taskId
    );
    expect(s1).toEqual(['@libs/b#tc', '@libs/a#lint']);
    expect(s2).toEqual(['@libs/d#tc', '@libs/c#lint']);
  });

  test('partitionPrTasks weights unmeasured verify:bundle-budget ahead of lint tasks', () => {
    const tasks: DryRunTask[] = [
      '@libs/a#lint',
      '@apps/product-ts#verify:bundle-budget',
      '@libs/b#lint',
      '@libs/c#tc',
    ].map((taskId) => ({
      taskId,
      hash: taskId,
      command: 'bun run',
      directory: 'libs/x',
      dependencies: [],
    }));
    const s1 = partitionPrTasks(tasks, { index: 1, total: 2 }, {}).map(
      (t) => t.taskId
    );
    const s2 = partitionPrTasks(tasks, { index: 2, total: 2 }, {}).map(
      (t) => t.taskId
    );
    expect(s1).toEqual([
      '@apps/product-ts#verify:bundle-budget',
      '@libs/b#lint',
    ]);
    expect(s2).toEqual(['@libs/c#tc', '@libs/a#lint']);
  });
});

describe('turbo-ci-plan task cost floors', () => {
  test('partitionPrTasks isolates tools-harness-ts#test using its floor even when recorded low', () => {
    const tasks: DryRunTask[] = [
      '@libs/tools-harness-ts#test',
      '@libs/a#tc',
      '@libs/b#tc',
      '@libs/c#lint',
    ].map((taskId) => ({
      taskId,
      hash: taskId,
      command: 'bun run',
      directory: 'libs/x',
      dependencies: [],
    }));
    const recorded = {
      '@libs/tools-harness-ts#test': 4,
      '@libs/a#tc': 15,
      '@libs/b#tc': 15,
      '@libs/c#lint': 4,
    };
    const s1 = partitionPrTasks(tasks, { index: 1, total: 2 }, recorded).map(
      (t) => t.taskId
    );
    const s2 = partitionPrTasks(tasks, { index: 2, total: 2 }, recorded).map(
      (t) => t.taskId
    );
    expect(s1).toEqual(['@libs/tools-harness-ts#test']);
    expect(s2).toEqual(['@libs/a#tc', '@libs/b#tc', '@libs/c#lint']);
  });

  test('partitionPrTasks enforces type floors when stale recorded costs are low', () => {
    const tasks: DryRunTask[] = [
      '@libs/a#lint',
      '@libs/b#tc',
      '@libs/c#lint',
      '@libs/d#tc',
    ].map((taskId) => ({
      taskId,
      hash: taskId,
      command: 'bun run',
      directory: 'libs/x',
      dependencies: [],
    }));
    const stale = {
      '@libs/a#lint': 4,
      '@libs/b#tc': 4,
      '@libs/c#lint': 4,
      '@libs/d#tc': 4,
    };
    const s1 = partitionPrTasks(tasks, { index: 1, total: 2 }, stale).map(
      (t) => t.taskId
    );
    const s2 = partitionPrTasks(tasks, { index: 2, total: 2 }, stale).map(
      (t) => t.taskId
    );
    expect(s1).toEqual(['@libs/b#tc', '@libs/a#lint']);
    expect(s2).toEqual(['@libs/d#tc', '@libs/c#lint']);
  });
});

function executedIds(
  plan: Awaited<ReturnType<typeof planOrNull>>
): readonly string[] {
  return plan?.toExecute.map((task) => task.taskId) ?? [];
}

describe('turbo-ci-plan sharded planOrNull', () => {
  test('planOrNull across shards covers every selected task cleanly', async () => {
    const spy = spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      const shards = await Promise.all(
        ['1/2', '2/2'].map((spec) =>
          planOrNull({
            runArgs: ['run', 'verify:ci'],
            cache: 'local:rw',
            env: { VERIFY_PR_SHARD: spec },
            changes: [{ path: 'tsconfig.base.json', deleted: false }],
            root: ROOT,
            captureDryRun: fixtureDryRun,
          })
        )
      );
      const ids = shards.flatMap(executedIds);
      expect(ids.sort()).toEqual([
        '@apps/product-ts#tc',
        '@libs/tools-harness-ts#lint',
        '@libs/tools-harness-ts#tc',
      ]);
      expect(new Set(ids).size).toBe(3);
    } finally {
      spy.mockRestore();
    }
  });
});

test('large app and harness type checks occupy separate runners before sharing one', () => {
  const names = ['games', 'battleship', 'connect-four', 'numberlink'];
  const total = names.length + 2;
  const tasks: DryRunTask[] = [
    '@libs/tools-harness-ts#test',
    '@apps/product-ts#verify:worker-bundle',
    '@apps/product-ts#tc',
    '@apps/synthetic-population-worker-ts#tc',
    ...names.map((name) => '@libs/' + name + '-harness-ts#tc'),
  ].map((taskId) => ({
    taskId,
    hash: taskId,
    command: 'bun run',
    directory: 'libs/x',
    dependencies: [],
  }));
  const shards = Array.from({ length: total }, (_, i) =>
    partitionPrTasks(tasks, { index: i + 1, total }, {})
  );
  for (const shard of shards)
    expect(shard.filter((task) => task.taskId.endsWith('#tc'))).toHaveLength(1);
  expect(
    shards
      .flat()
      .map((t) => t.taskId)
      .sort()
  ).toEqual(tasks.map((t) => t.taskId).sort());
  for (const [index, bucket] of shards.entries()) {
    expect(
      partitionPrTasks([...tasks].reverse(), { index: index + 1, total }, {})
    ).toEqual(bucket);
  }
});

test.each([
  '@libs/connect-four-harness-ts#test',
  '@libs/game-matchmaking-harness-ts#test',
])(
  'slow suites including %s spread across runners and the longest avoids preflight',
  (suite) => {
    const tasks = [
      '@libs/quoridor-harness-ts#test',
      '@libs/battleship-client-ts#test',
      '@libs/games-harness-ts#tc',
      '@libs/light-cycles-harness-ts#tc',
      '@libs/chess-root-harness-ts#test',
      suite,
    ].map((taskId) => ({
      taskId,
      hash: taskId,
      command: 'bun run',
      directory: 'libs/x',
      dependencies: [],
    }));
    const shards = Array.from({ length: 4 }, (_, i) =>
      partitionPrTasks(tasks, { index: i + 1, total: 4 }, {})
    );
    for (const shard of shards)
      expect(
        shard.filter((task) => task.taskId.endsWith('#test'))
      ).toHaveLength(1);
    expect(shards[0]?.map((task) => task.taskId)).not.toContain(
      '@libs/quoridor-harness-ts#test'
    );
    expect(shards.flat()).toHaveLength(tasks.length);
  }
);

test('all PR checks consuming the same web build run on one shard', () => {
  const tasks = ['bundle-budget', 'worker-bundle', 'worker-retirement'].map(
    (name) => ({
      taskId: '@apps/product-ts#verify:' + name,
      hash: name,
      command: 'bun run',
      directory: 'apps/product-ts',
      dependencies: ['@apps/product-ts#build'],
    })
  );
  const shards = Array.from({ length: 4 }, (_, i) =>
    partitionPrTasks(tasks, { index: i + 1, total: 4 }, {})
  );
  expect(shards.filter((shard) => shard.length > 0)).toHaveLength(1);
  expect(
    shards
      .flat()
      .map((t) => t.taskId)
      .sort()
  ).toEqual(tasks.map((t) => t.taskId).sort());
});

test('cached shared libraries cannot crowd client type checks onto the same runner', () => {
  const clients = ['spaces', 'chess-root', 'numberlink', 'friends'];
  const tasks = [
    ...clients.map((name) => '@libs/' + name + '-client-ts#tc'),
    ...clients.map((name) => '@libs/' + name + '-shared-ts#tc'),
    '@libs/tools-harness-ts#test',
    '@libs/games-harness-ts#tc',
  ].map((taskId) => ({
    taskId,
    hash: taskId,
    command: 'bun run',
    directory: 'libs/x',
    dependencies: [],
  }));
  const shards = clients.map((_, i) =>
    partitionPrTasks(tasks, { index: i + 1, total: clients.length }, {})
  );
  for (const shard of shards)
    expect(
      shard.filter((task) => task.taskId.endsWith('-client-ts#tc'))
    ).toHaveLength(1);
  expect(
    shards
      .flat()
      .map((t) => t.taskId)
      .sort()
  ).toEqual(tasks.map((t) => t.taskId).sort());
});

test('the root harness gets a runner before client lint checks fill it', () => {
  const tasks = [
    '@libs/harness-ts#tc',
    '@libs/alpha-harness-ts#tc',
    '@libs/beta-harness-ts#tc',
    '@libs/gamma-harness-ts#tc',
    ...['a', 'b', 'c', 'd'].map((name) => '@libs/' + name + '-client-ts#lint'),
  ].map((taskId) => ({
    taskId,
    hash: taskId,
    command: 'bun run',
    directory: 'libs/x',
    dependencies: [],
  }));
  const shards = Array.from({ length: 4 }, (_, i) =>
    partitionPrTasks(tasks, { index: i + 1, total: 4 }, {})
  );
  for (const shard of shards)
    expect(
      shard.filter((task) => task.taskId.endsWith('-client-ts#lint'))
    ).toHaveLength(1);
});

test('a cold suite and its type check use different runners at similar load', () => {
  const tasks = [
    '@libs/battleship-client-ts#test',
    '@libs/quoridor-harness-ts#test',
    '@libs/quoridor-harness-ts#tc',
  ].map((taskId) => ({
    taskId,
    hash: taskId,
    command: 'bun run',
    directory: 'libs/x',
    dependencies: [],
  }));
  const shards = [1, 2].map((index) =>
    partitionPrTasks(tasks, { index, total: 2 }, {})
  );
  for (const shard of shards)
    expect(
      shard.filter((task) =>
        task.taskId.startsWith('@libs/quoridor-harness-ts#')
      )
    ).toHaveLength(1);
});

test('nested Bun workers leave room for the other checks on a cold runner', () => {
  const parallel = '@pkgs/chess-board-root-harness-ts#test';
  const tasks = [
    parallel,
    ...['a', 'b', 'c', 'd'].map((name) => '@libs/' + name + '-harness-ts#test'),
    ...['e', 'f', 'g'].map((name) => '@libs/' + name + '-harness-ts#tc'),
  ].map((taskId) => ({
    taskId,
    hash: taskId,
    command: taskId === parallel ? 'bun test --parallel=3 tests' : 'bun test',
    directory: 'libs/x',
    dependencies: [],
  }));
  const shards = [1, 2, 3, 4].map((index) =>
    partitionPrTasks(tasks, { index, total: 4 }, {})
  );
  expect(
    shards
      .find((bucket) => bucket.some((task) => task.taskId === parallel))
      ?.map((task) => task.taskId)
  ).toEqual([parallel]);
  expect(
    shards
      .flat()
      .map((task) => task.taskId)
      .sort()
  ).toEqual(tasks.map((task) => task.taskId).sort());
});

test('parallel Bun suites still share the remaining runner capacity with small checks', () => {
  const tasks = Array.from({ length: 41 }, (_, index) => {
    const taskId =
      index === 0
        ? '@pkgs/chess-board-root-harness-ts#test'
        : '@libs/feature-' + String(index) + '-client-ts#lint';
    return {
      taskId,
      hash: taskId,
      command: index === 0 ? 'bun test --parallel=3 tests' : 'bun run lint',
      directory: 'libs/x',
      dependencies: [],
    };
  });
  const shards = [1, 2].map((index) =>
    partitionPrTasks(tasks, { index, total: 2 }, {})
  );
  const counts = shards.map(
    (bucket) => bucket.filter((task) => task.taskId.endsWith('#lint')).length
  );
  expect(Math.min(...counts)).toBeGreaterThanOrEqual(12);
});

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
