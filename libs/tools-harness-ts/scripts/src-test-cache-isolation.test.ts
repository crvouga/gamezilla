import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  jsonArrayField,
  jsonField,
  jsonRecordField,
  jsonStringArray,
  requiredString,
} from './json-fields';
import { readPackageTurbos } from './turbo-config';

const repo = join(import.meta.dirname, '../../..');
const turboConfig: unknown = JSON.parse(
  readFileSync(join(repo, 'turbo.json'), 'utf8')
);

function turboTask(name: string) {
  const task = jsonRecordField(jsonRecordField(turboConfig, 'tasks'), name);
  return {
    inputs: present(
      jsonStringArray(jsonField(task, 'inputs')),
      `turbo task ${name} inputs`
    ),
    dependsOn: jsonStringArray(jsonField(task, 'dependsOn')),
  };
}

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'src-test-cache-'));
  writeFileSync(join(root, '.gitignore'), 'node_modules/\n.turbo/\n');
  writeFileSync(join(root, 'bun.lock'), '');
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      name: 'fixture',
      packageManager: `bun@${Bun.version}`,
      workspaces: ['pkgs/*'],
    })
  );
  const tasks = Object.fromEntries(
    ['src', 'lint', 'tc', 'test'].map((name) => [
      name,
      {
        inputs: turboTask(name).inputs.filter(
          (input) => !input.startsWith('$TURBO_ROOT$')
        ),
        dependsOn: turboTask(name).dependsOn,
        outputs: [],
      },
    ])
  );
  writeFileSync(join(root, 'turbo.json'), JSON.stringify({ tasks }));
  for (const name of ['a', 'b', 'c']) {
    const dir = join(root, 'pkgs', name);
    mkdirSync(join(dir, 'src'), { recursive: true });
    mkdirSync(join(dir, 'tests'), { recursive: true });
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: `@p/${name}`,
        scripts: { lint: 'echo lint', tc: 'echo tc', test: 'echo test' },
        ...(name === 'a'
          ? {}
          : {
              dependencies: {
                [`@p/${name === 'b' ? 'a' : 'b'}`]: 'workspace:*',
              },
            }),
      })
    );
    writeFileSync(join(dir, 'src/index.ts'), 'export const value = 1;');
  }
  writeFileSync(
    join(root, 'pkgs/a/tests/tactical-positions.ts'),
    'export const positions = [1];'
  );
  return root;
}

function hashes(root: string): Record<string, string> {
  const output = execFileSync(
    process.execPath,
    [
      join(repo, 'node_modules/turbo/bin/turbo'),
      'run',
      'lint',
      'tc',
      'test',
      '--dry=json',
      '--cache=local:r',
      '--framework-inference=false',
    ],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, TURBO_CACHE_DIR: join(root, '.turbo/cache') },
    }
  );
  const plan: unknown = JSON.parse(output);
  return Object.fromEntries(
    present(jsonArrayField(plan, 'tasks'), 'turbo plan tasks').map((task) => [
      requiredString(task, 'taskId'),
      requiredString(task, 'hash'),
    ])
  );
}

// regression: test-fixture-invalidates-transitive-consumers
test('test helpers and data invalidate their owner, while production edits invalidate consumers', () => {
  const root = fixture();
  try {
    const before = hashes(root);
    writeFileSync(
      join(root, 'pkgs/a/tests/tactical-positions.ts'),
      'export const positions = [2];'
    );
    writeFileSync(join(root, 'pkgs/a/tests/positions.json'), '[2]');
    const testsChanged = hashes(root);
    for (const task of ['lint', 'tc', 'test']) {
      expect(testsChanged[`@p/a#${task}`]).not.toBe(before[`@p/a#${task}`]);
      for (const consumer of ['b', 'c'])
        expect(
          testsChanged[`@p/${consumer}#${task}`],
          `${consumer} ${task}`
        ).toBe(before[`@p/${consumer}#${task}`]);
    }
    writeFileSync(join(root, 'pkgs/a/src/index.ts'), 'export const value = 2;');
    const productionChanged = hashes(root);
    for (const consumer of ['b', 'c'])
      for (const task of ['lint', 'tc', 'test'])
        expect(productionChanged[`@p/${consumer}#${task}`]).not.toBe(
          testsChanged[`@p/${consumer}#${task}`]
        );
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
});

// regression: required-check-policy-invalidates-product-checks
test('removing verify:start invalidates its owner and keeps product checks reusable', () => {
  const root = fixture();
  try {
    const config = present(
      readPackageTurbos(repo).find(
        (pkg) => pkg.name === '@libs/infra-shared-ts'
      ),
      "readPackageTurbos(repo).find( (pkg) => pkg.name === '@libs/infra-shared-ts' )"
    );
    writeFileSync(
      join(root, 'pkgs/a/turbo.json'),
      JSON.stringify({
        extends: ['//'],
        tasks: {
          src: {
            inputs: present(
              present(config.file.tasks, 'config.file.tasks')['src'],
              "config.file.tasks!['src']"
            ).inputs,
          },
        },
      })
    );
    const directory = join(
      root,
      'pkgs/a/tofu/modules/repository/required-checks'
    );
    mkdirSync(directory, { recursive: true });
    const file = join(directory, 'verify-start.json');
    writeFileSync(
      file,
      JSON.stringify({ context: 'verify:start', integration_id: 15368 })
    );
    const before = hashes(root);
    unlinkSync(file);
    const after = hashes(root);
    expect(after['@p/a#test']).not.toBe(before['@p/a#test']);
    for (const task of ['lint', 'tc'])
      for (const consumer of ['b', 'c'])
        expect(after[`@p/${consumer}#${task}`]).toBe(
          before[`@p/${consumer}#${task}`]
        );
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
});

test('editing tofu/modules/repository/main.tf invalidates only its owner and keeps consumers reusable', () => {
  const root = fixture();
  try {
    const config = present(
      readPackageTurbos(repo).find(
        (pkg) => pkg.name === '@libs/infra-shared-ts'
      ),
      'missing @libs/infra-shared-ts turbo config'
    );
    writeFileSync(
      join(root, 'pkgs/a/turbo.json'),
      JSON.stringify({
        extends: ['//'],
        tasks: {
          src: {
            inputs: present(
              present(config.file.tasks, 'config.file.tasks')['src'],
              "config.file.tasks['src']"
            ).inputs,
          },
        },
      })
    );
    const directory = join(root, 'pkgs/a/tofu/modules/repository');
    mkdirSync(directory, { recursive: true });
    const file = join(directory, 'main.tf');
    writeFileSync(file, 'resource "example" "main" {}\n');
    const before = hashes(root);
    writeFileSync(file, 'resource "example" "main" {\n  updated = true\n}\n');
    const after = hashes(root);
    expect(after['@p/a#test']).not.toBe(before['@p/a#test']);
    for (const task of ['lint', 'tc'])
      for (const consumer of ['b', 'c'])
        expect(after[`@p/${consumer}#${task}`]).toBe(
          before[`@p/${consumer}#${task}`]
        );
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
});
