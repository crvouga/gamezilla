import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  jsonObjectFromText,
  requiredString,
  stringList,
  stringRecord,
} from './json-shape';
import {
  addPackageScripts,
  dry,
  firstTask,
  fixture,
  rootTaskField,
  taskNamed,
} from './turbo-cache-key-fixture';
import { readTurboTasks } from './turbo-config';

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
