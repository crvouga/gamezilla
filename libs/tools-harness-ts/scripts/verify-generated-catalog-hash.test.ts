import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { asArrayOf, asRecord, asString, requiredField } from './json-checks';
import { readTurboTasks } from './turbo-config';

const REPO = join(import.meta.dir, '../../..');
const TASKS = ['ci:i18n', 'verify:brand-policy', 'verify:rebrand'] as const;

function fixture(root: string): void {
  const write = (path: string, value: unknown) =>
    writeFileSync(join(root, path), JSON.stringify(value));
  mkdirSync(join(root, 'libs/tools-harness-ts'), { recursive: true });
  mkdirSync(join(root, 'libs/app-root-shared-ts/locales/en'), {
    recursive: true,
  });
  mkdirSync(join(root, 'libs/connect-four-client-ts/src'), { recursive: true });
  write('package.json', {
    name: 'fixture',
    packageManager: `bun@${Bun.version}`,
    workspaces: ['libs/*'],
  });
  write('libs/tools-harness-ts/package.json', {
    name: '@libs/tools-harness-ts',
    scripts: Object.fromEntries(TASKS.map((name) => [name, 'echo check'])),
  });
  const policy = readTurboTasks(REPO);
  write('turbo.json', {
    tasks: Object.fromEntries(
      TASKS.map((name) => [
        name,
        {
          inputs: present(
            policy[`@libs/tools-harness-ts#${name}`],
            'policy[`@libs/tools-harness-ts#${name}`]'
          ).inputs,
          outputs: [],
        },
      ])
    ),
  });
  writeFileSync(join(root, 'bun.lock'), '');
  writeFileSync(
    join(root, '.gitignore'),
    'libs/app-root-shared-ts/locales/*/messages.po\n'
  );
  writeFileSync(
    join(root, 'libs/connect-four-client-ts/src/label.tsx'),
    'export const label = "Drop a disc";'
  );
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '.'], { cwd: root });
}

function hashes(root: string): Record<string, string> {
  const result = execFileSync(
    process.execPath,
    [
      join(REPO, 'node_modules/turbo/bin/turbo'),
      'run',
      ...TASKS,
      '--framework-inference=false',
      '--dry=json',
      '--no-daemon',
    ],
    { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const summary = asRecord(JSON.parse(result), 'turbo summary');
  const tasks = asArrayOf(asRecord)(summary['tasks'], 'turbo summary tasks');
  return Object.fromEntries(
    tasks.map((task) => [
      requiredField(task, 'taskId', asString, 'turbo summary task'),
      requiredField(task, 'hash', asString, 'turbo summary task'),
    ])
  );
}

// regression: verify-generated-catalog-timestamp-hash-drift
test('generated catalog timestamps do not change check hashes, but source copy does', () => {
  mkdirSync(join(REPO, '.cache'), { recursive: true });
  const root = mkdtempSync(join(REPO, '.cache/catalog-hash-'));
  try {
    fixture(root);
    const catalog = join(
      root,
      'libs/app-root-shared-ts/locales/en/messages.po'
    );
    writeFileSync(catalog, '"POT-Creation-Date: 2026-11-30 06:30+0000\\n"');
    const planned = hashes(root);
    writeFileSync(catalog, '"POT-Creation-Date: 2026-11-30 06:39+0000\\n"');
    expect(hashes(root)).toEqual(planned);
    writeFileSync(
      join(root, 'libs/connect-four-client-ts/src/label.tsx'),
      'export const label = "Choose a column";'
    );
    const changed = hashes(root);
    for (const id of Object.keys(planned))
      expect(changed[id]).not.toBe(planned[id]);
  } finally {
    removeTree(root);
  }
});
