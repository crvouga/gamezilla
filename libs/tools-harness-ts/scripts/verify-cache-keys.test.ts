import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  jsonObject,
  jsonObjectFromText,
  requiredString,
  stringList,
  stringRecord,
  type TaskConfig,
  taskTable,
} from './json-shape';
import { readTurboTasks } from './turbo-config';
import { cacheDiagnostics } from './verify-cache-diagnostics';

type DryTask = { taskId: string; hash: string; inputs: Record<string, string> };

const ROOT_TURBO = join(import.meta.dirname, '../../../turbo.json');
const rootTurbo = jsonObjectFromText(
  readFileSync(ROOT_TURBO, 'utf8'),
  'turbo.json'
);
const config = {
  globalEnv: stringList(rootTurbo['globalEnv'], 'turbo.json globalEnv'),
  globalPassThroughEnv: stringList(
    rootTurbo['globalPassThroughEnv'],
    'turbo.json globalPassThroughEnv'
  ),
  tasks: taskTable(rootTurbo['tasks'], 'turbo.json tasks'),
};

type RootTaskField = 'inputs' | 'outputs' | 'env';

function rootTaskField(name: string, field: RootTaskField): readonly string[] {
  const task: TaskConfig = present(config.tasks[name], `turbo.json ${name}`);
  return present(task[field], `turbo.json ${name}.${field}`);
}

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'verify-cache-keys-'));
  writeFileSync(join(root, '.gitignore'), 'node_modules/\ndist/\n.turbo/\n');
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      name: 'fixture',
      packageManager: `bun@${Bun.version}`,
      scripts: {
        build: 'echo build',
        consume: 'echo consume',
        independent: 'echo independent',
      },
    })
  );
  writeFileSync(join(root, 'source.ts'), 'export const value = 1;\n');
  writeFileSync(
    join(root, 'turbo.json'),
    JSON.stringify({
      globalEnv: config.globalEnv,
      globalPassThroughEnv: config.globalPassThroughEnv,
      tasks: {
        build: {
          inputs: rootTaskField('build', 'inputs').filter(
            (input: string) => !input.startsWith('$TURBO_ROOT$')
          ),
          outputs: rootTaskField('build', 'outputs'),
          env: rootTaskField('build', 'env'),
        },
        consume: { dependsOn: ['build'] },
        independent: {},
      },
    })
  );
  const vite = join(root, 'node_modules/.vite/deps');
  mkdirSync(vite, { recursive: true });
  writeFileSync(
    join(vite, '_metadata.json'),
    JSON.stringify({ cacheDir: root, timestamp: root.length })
  );
  return root;
}

function dryTask(value: unknown): DryTask {
  const task = jsonObject(value, 'turbo dry-run task');
  const inputs = task['inputs'];
  return {
    taskId: requiredString(task['taskId'], 'turbo dry-run taskId'),
    hash: requiredString(task['hash'], 'turbo dry-run hash'),
    inputs:
      inputs === undefined ? {} : stringRecord(inputs, 'turbo dry-run inputs'),
  };
}

function dry(
  root: string,
  tasks: string[],
  overrides: NodeJS.ProcessEnv = {}
): DryTask[] {
  const stdout = execFileSync(
    process.execPath,
    [
      join(import.meta.dirname, '../../../node_modules/turbo/bin/turbo'),
      'run',
      ...tasks,
      '--framework-inference=false',
      '--cache=local:rw',
      '--dry=json',
    ],
    {
      cwd: root,
      env: { ...process.env, ...overrides },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  const dryRun = jsonObjectFromText(stdout, 'turbo --dry=json');
  const listed: unknown = dryRun['tasks'];
  if (!Array.isArray(listed))
    throw new TypeError('turbo dry run lists no tasks');
  return listed.map(dryTask);
}

function firstTask(tasks: readonly DryTask[]): DryTask {
  return present(tasks[0], 'first dry-run task');
}

function taskWhere(
  tasks: readonly DryTask[],
  what: string,
  matches: (task: DryTask) => boolean
): DryTask {
  return present(tasks.find(matches), `dry-run task ${what}`);
}

function taskNamed(tasks: readonly DryTask[], taskId: string): DryTask {
  return taskWhere(tasks, taskId, (task) => task.taskId === taskId);
}

function addPackageScripts(
  root: string,
  additions: Readonly<Record<string, string>>
): void {
  const packagePath = join(root, 'package.json');
  const manifest = jsonObjectFromText(
    readFileSync(packagePath, 'utf8'),
    packagePath
  );
  const scripts = stringRecord(manifest['scripts'], 'package.json scripts');
  writeFileSync(
    packagePath,
    JSON.stringify({ ...manifest, scripts: { ...scripts, ...additions } })
  );
}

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

const PLATFORM_KEY = {
  platform: 'darwin',
  arch: 'arm64',
  bun: '1.4.2',
  chrome: '154',
};

function applyVerdictChange(
  change: string,
  paths: {
    readonly source: string;
    readonly test: string;
    readonly key: string;
  }
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  if (change === 'source')
    writeFileSync(paths.source, 'export const value = 2;');
  else if (change === 'test')
    writeFileSync(
      paths.test,
      'test("window scores", () => { throw Error(); });'
    );
  else if (change in PLATFORM_KEY)
    writeFileSync(
      paths.key,
      JSON.stringify({ ...PLATFORM_KEY, [change]: 'changed' })
    );
  else if (change !== 'unchanged')
    env[change] = change === 'PBT_RANDOM' ? '1' : '7';
  return env;
}

test.each([
  'source',
  'test',
  'platform',
  'arch',
  'bun',
  'chrome',
  'FC_SEED',
  'PBT_NUM_RUNS',
  'PBT_RANDOM',
  'unchanged',
])('test verdict key tracks %s', (change) => {
  const root = fixture();
  try {
    addPackageScripts(root, { test: 'bun test tests' });
    writeFileSync(
      join(root, 'turbo.json'),
      JSON.stringify({
        tasks: {
          test: {
            inputs: rootTaskField('test', 'inputs'),
            env: rootTaskField('test', 'env'),
            outputs: [],
          },
        },
      })
    );
    mkdirSync(join(root, 'tests'));
    const testPath = join(root, 'tests/window-inference.test.ts');
    writeFileSync(testPath, 'test("window scores", () => {});');
    const keyPath = join(root, 'turbo-platform-key.json');
    writeFileSync(keyPath, JSON.stringify(PLATFORM_KEY));
    const initial = firstTask(dry(root, ['test']));
    expect(Object.keys(initial.inputs)).toContain('source.ts');
    expect(Object.keys(initial.inputs)).toContain(
      'tests/window-inference.test.ts'
    );
    expect(Object.keys(initial.inputs)).toContain('turbo-platform-key.json');
    const env = applyVerdictChange(change, {
      source: join(root, 'source.ts'),
      test: testPath,
      key: keyPath,
    });
    const updated = firstTask(dry(root, ['test'], env)).hash;
    if (change === 'unchanged') expect(updated).toBe(initial.hash);
    else expect(updated).not.toBe(initial.hash);
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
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

function twoPackages(rootDependsOnB: boolean): string {
  const root = mkdtempSync(join(tmpdir(), 'verify-cache-keys-'));
  writeFileSync(join(root, '.gitignore'), 'node_modules/\n.turbo/\n');
  writeFileSync(join(root, 'bun.lock'), '');
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      name: 'fixture',
      packageManager: `bun@${Bun.version}`,
      workspaces: ['pkgs/*'],
      devDependencies: rootDependsOnB ? { '@p/b': 'workspace:*' } : {},
    })
  );
  for (const name of ['a', 'b']) {
    mkdirSync(join(root, 'pkgs', name), { recursive: true });
    writeFileSync(
      join(root, 'pkgs', name, 'package.json'),
      JSON.stringify({ name: `@p/${name}`, scripts: { build: 'echo built' } })
    );
    writeFileSync(join(root, 'pkgs', name, 'source.ts'), 'export {};\n');
  }
  writeFileSync(
    join(root, 'turbo.json'),
    JSON.stringify({
      tasks: { build: { inputs: ['$TURBO_DEFAULT$'], outputs: [] } },
    })
  );
  return root;
}

// regression: root-workspace-dependency-invalidates-every-task
test('a package the root manifest depends on is hashed into every task', () => {
  const hashOfA = (root: string) =>
    taskNamed(dry(root, ['build']), '@p/a#build').hash;
  for (const rootDependsOnB of [true, false]) {
    const root = twoPackages(rootDependsOnB);
    try {
      const before = hashOfA(root);
      writeFileSync(join(root, 'pkgs/b/source.ts'), 'export const b = 1;\n');
      if (rootDependsOnB) expect(hashOfA(root)).not.toBe(before);
      else expect(hashOfA(root)).toBe(before);
    } finally {
      removeTree(root, { whenLocked: 'leave' });
    }
  }
});

function dependencyMap(
  value: unknown,
  field: string
): Readonly<Record<string, string>> {
  return value === undefined ? {} : stringRecord(value, field);
}

// regression: root-workspace-dependency-invalidates-every-task
test('the root manifest depends on no workspace package', () => {
  const root = join(import.meta.dirname, '../../..');
  const manifest = jsonObjectFromText(
    readFileSync(join(root, 'package.json'), 'utf8'),
    'package.json'
  );
  const packages = new Set(
    stringList(manifest['workspaces'], 'package.json workspaces').flatMap(
      (pattern) =>
        [
          ...new Bun.Glob(`${pattern}/package.json`).scanSync({ cwd: root }),
        ].map((path) =>
          requiredString(
            jsonObjectFromText(readFileSync(join(root, path), 'utf8'), path)[
              'name'
            ],
            `${path} name`
          )
        )
    )
  );
  expect(packages.size).toBeGreaterThan(100);
  const internal = [
    'dependencies',
    'devDependencies',
    'optionalDependencies',
    'peerDependencies',
  ].flatMap((field) =>
    Object.entries(dependencyMap(manifest[field], field))
      .filter(
        ([name, version]) =>
          packages.has(name) || version.startsWith('workspace:')
      )
      .map(([name]) => `${field}.${name}`)
  );
  expect(internal).toEqual([]);
});

// regression: tools-test-unhashed-model-bindings
test.each([
  'libs/games-harness-ts/tests/quint/matched-game.binding.ts',
  'specs/games/matched-game.qnt',
  'libs/chess-root-harness-ts/package.json',
  'libs/chess-root-harness-ts/turbo.json',
  'libs/profile-harness-ts/src/username.steps.ts',
  '.github/actions/setup/action.yml',
  'apps/product-ts/scripts/ui-quality/sources.json',
])('repository tooling verdict invalidates on %s', (path) => {
  const root = fixture();
  const inputs = present(
    readTurboTasks()['@libs/tools-harness-ts#test'],
    '@libs/tools-harness-ts#test'
  ).inputs;
  try {
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'fixture',
        packageManager: `bun@${Bun.version}`,
        workspaces: ['libs/tools-harness-ts'],
      })
    );
    mkdirSync(join(root, 'libs/tools-harness-ts'), { recursive: true });
    writeFileSync(
      join(root, 'libs/tools-harness-ts/package.json'),
      JSON.stringify({
        name: '@libs/tools-harness-ts',
        scripts: { build: 'echo verified' },
      })
    );
    writeFileSync(join(root, 'bun.lock'), '');
    writeFileSync(
      join(root, 'turbo.json'),
      JSON.stringify({
        tasks: {
          build: { inputs, outputs: [] },
        },
      })
    );
    const before = firstTask(dry(root, ['@libs/tools-harness-ts#build'])).hash;
    const absolute = join(root, path);
    mkdirSync(join(absolute, '..'), { recursive: true });
    writeFileSync(absolute, path.endsWith('.json') ? '{}' : 'changed binding');
    expect(
      firstTask(dry(root, ['@libs/tools-harness-ts#build'])).hash,
      path
    ).not.toBe(before);
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
});
