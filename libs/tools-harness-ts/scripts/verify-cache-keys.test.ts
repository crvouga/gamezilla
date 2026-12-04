import { expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  addPackageScripts,
  config,
  dry,
  firstTask,
  fixture,
  rootTaskField,
  taskNamed,
  taskWhere,
} from './turbo-cache-key-fixture';
import { cacheDiagnostics } from './verify-cache-diagnostics';

test('unlimited local results cannot satisfy a bounded runner cache key', () => {
  const root = fixture();
  try {
    const bounded = dry(root, ['build', 'independent'], {
      VERIFY_TIME_LIMITS: 'on',
    });
    const unlimited = dry(root, ['build', 'independent'], {
      VERIFY_TIME_LIMITS: 'off',
    });
    for (const task of bounded)
      expect(
        unlimited.find((other) => other.taskId === task.taskId)?.hash
      ).not.toBe(task.hash);
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
});

test('explicit spec fingerprints remain hashed even though their cache directory is ignored', () => {
  const root = fixture();
  try {
    writeFileSync(
      join(root, '.gitignore'),
      'node_modules/\n.cache/\n.turbo/\n'
    );
    mkdirSync(join(root, '.cache/spec-inputs'), { recursive: true });
    const parts = [
      '.cache/spec-inputs/part-0.json',
      '.cache/spec-inputs/part-1.json',
    ] as const;
    for (const part of parts)
      writeFileSync(join(root, part), '{"source":"before"}');
    const inputs = rootTaskField('test:spec:0', 'inputs').filter(
      (input) => !input.startsWith('$TURBO_ROOT$')
    );
    writeFileSync(
      join(root, 'turbo.json'),
      JSON.stringify({
        tasks: {
          build: { inputs, outputs: [] },
          independent: {
            inputs: inputs.map((input) => input.replace('part-0', 'part-1')),
            outputs: [],
          },
        },
      })
    );
    const before = dry(root, ['build', 'independent']);
    expect(
      Object.keys(
        taskWhere(before, 'build', (task) => task.taskId.endsWith('build'))
          .inputs
      )
    ).toContain(parts[0]);
    writeFileSync(join(root, parts[0]), '{"source":"after"}');
    const after = dry(root, ['build', 'independent']);
    for (const task of after) {
      const previous = taskNamed(before, task.taskId);
      expect(task.hash === previous.hash).toBe(
        task.taskId.endsWith('independent')
      );
    }
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
});

test('exact task selection preserves dependency hashes across shards, secrets, runs and absolute checkout paths', () => {
  const roots: readonly [string, string] = [fixture(), fixture()];
  try {
    const full = dry(roots[0], ['consume', 'independent']);
    const selected = dry(roots[1], ['consume'], {
      VERIFY_SHARD: '15',
      VERIFY_CONCURRENCY: '2',
      TURBO_TOKEN: 'fake-test-token',
      GITHUB_RUN_ID: 'different-run',
      GITHUB_WORKSPACE: '/different/absolute/path',
      GITHUB_JOB: 'different-job',
      RAYON_NUM_THREADS: '4',
      VERIFY_LINT_THREADS: '4',
      GOMAXPROCS: '4',
      MODEL_VERIFY_CONCURRENCY: '8',
      VERIFY_TEST_CONCURRENCY: '1',
      VERIFY_SOLVER_SLOTS: '1',
      VERIFY_CACHE_CONCURRENCY: '1',
    });
    expect(selected.length).toBe(2);
    const hashes = new Map(full.map((task) => [task.taskId, task.hash]));
    for (const task of selected)
      expect(task.hash).toBe(present(hashes.get(task.taskId), task.taskId));
  } finally {
    for (const root of roots) removeTree(root, { whenLocked: 'leave' });
  }
});

// regression: verify-vite-generated-build-inputs
test('literal volatile Vite metadata is excluded while real source remains hashed', () => {
  const root = fixture();
  try {
    const first = firstTask(dry(root, ['build']));
    expect(Object.keys(first.inputs)).toContain('source.ts');
    expect(
      Object.keys(first.inputs).some((path) => path.includes('node_modules/'))
    ).toBe(false);
    writeFileSync(join(root, 'source.ts'), 'export const value = 2;\n');
    expect(firstTask(dry(root, ['build'])).hash).not.toBe(first.hash);
    expect(rootTaskField('build', 'outputs')).toContain('dist/**');
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
});

test('miss diagnostics distinguish absent artifacts, network failures, disabled cache and cold mode', () => {
  const base = {
    hit: false,
    source: null,
    command: '',
    directory: '',
    seconds: 60,
    durationSource: 'fallback' as const,
    dependencies: [],
  };
  const tasks = ['absent', 'network', 'disabled', 'cold'].map((taskId) => ({
    ...base,
    taskId,
    hash: taskId,
    cacheable: taskId !== 'disabled',
  }));
  const reasons = cacheDiagnostics(tasks, { absent: 404, network: 0 }).map(
    (row) => row.reason
  );
  expect(reasons[0]).toContain('compare prior plan');
  expect(reasons[1]).toContain('connectivity');
  expect(reasons[2]).toContain('explicitly disables');
  expect(reasons[3]).toContain('not performed');
});

// regression: cache-key-example-inherits-nightly-replays
test('a bounded spec verdict never satisfies an exploring run, nor one budget another', () => {
  const root = fixture();
  try {
    addPackageScripts(root, { 'test:spec:0': 'echo spec' });
    writeFileSync(
      join(root, 'turbo.json'),
      JSON.stringify({
        tasks: {
          'test:spec:0': {
            inputs: ['$TURBO_DEFAULT$'],
            env: rootTaskField('test:spec:0', 'env'),
            outputs: [],
          },
        },
      })
    );
    const hash = (env: NodeJS.ProcessEnv) =>
      firstTask(dry(root, ['test:spec:0'], env)).hash;
    const gate = hash({ QUINT_REPLAY_TRACES: undefined });
    const explore = hash({ QUINT_REPLAY_TRACES: 'all' });
    expect(explore).not.toBe(gate);
    expect(hash({ QUINT_REPLAY_TRACES: '8' })).not.toBe(explore);
    expect(hash({ QUINT_REPLAY_TRACES: '8' })).not.toBe(gate);
    expect(hash({ QUINT_REPLAY_TRACES: 'all' })).toBe(explore);
    const parts = Object.entries(config.tasks).filter(([id]) =>
      /^test:spec:\d+$/.test(id)
    );
    expect(parts.length).toBeGreaterThan(0);
    for (const [id, task] of parts)
      expect(task.env, id).toContain('QUINT_REPLAY_TRACES');
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
});
