import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { SERVICE_NAMES } from './stack-services';

const REPO_ROOT = join(import.meta.dirname, '../../..');

type Table = Record<string, unknown>;

function isTable(value: unknown): value is Table {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function json(path: string): unknown {
  return JSON.parse(readFileSync(join(REPO_ROOT, path), 'utf8'));
}

function tasksOf(path: string, prefix = ''): Table {
  const root = json(path);
  const table = isTable(root) ? root['tasks'] : undefined;
  if (!isTable(table)) throw new Error(`${path} has no tasks table`);
  return Object.fromEntries(
    Object.entries(table).map(([name, task]) => [`${prefix}${name}`, task])
  );
}

function scriptsOf(path: string): Table {
  const root = json(path);
  const table = isTable(root) ? root['scripts'] : undefined;
  if (!isTable(table)) throw new Error(`${path} has no scripts table`);
  return table;
}

const tasks: Table = {
  ...tasksOf('turbo.json'),
  ...tasksOf('apps/product-ts/turbo.json', '@apps/product-ts#'),
};
const scripts = scriptsOf('apps/product-ts/package.json');

function withTasksOf(task: unknown): string[] {
  const list = isTable(task) ? task['with'] : undefined;
  if (!Array.isArray(list)) return [];
  return list.filter((entry): entry is string => typeof entry === 'string');
}

function checkEveryServiceIsPersistentTask(): void {
  for (const name of SERVICE_NAMES) {
    expect(scripts[`dev:${name}`]).toBe(
      `bun run scripts/dev-service.ts ${name}`
    );
    expect(tasks[`@apps/product-ts#dev:${name}`]).toEqual({
      dependsOn: ['dev:prepare'],
      persistent: true,
      cache: false,
    });
  }
}

function checkDevTaskRunsAlongsideEveryService(): void {
  const dev = tasks['@apps/product-ts#dev'];
  expect(scripts['dev']).toBe('bun run scripts/dev-service.ts ready');
  expect(dev).toMatchObject({ persistent: true, dependsOn: ['dev:prepare'] });
  expect(withTasksOf(dev).sort()).toEqual(
    [
      ...SERVICE_NAMES.map((name) => `dev:${name}`),
      '@pkgs/ui-root-harness-ts#dev:storybook',
    ].sort()
  );
}

function checkBunDevIsOneTurboRun(): void {
  const launcher = readFileSync(
    join(REPO_ROOT, 'apps/product-ts/scripts/dev-run.ts'),
    'utf8'
  );
  expect(scriptsOf('package.json')).toMatchObject({
    dev: 'bun run apps/product-ts/scripts/dev-run.ts',
  });
  expect(launcher).toContain("'node_modules/.bin/turbo'");
  expect(launcher).toContain("'@apps/product-ts#dev'");
  // regression: workspace-reuses-dead-web-boot
  expect(launcher).toContain("'--continue=never'");
  expect(launcher).not.toMatch(
    /'--continue(?:=always|=dependencies-successful)?'/
  );
}

function checkStackPlannedAfterInstallAndMergeChecks(): void {
  expect(tasks['@apps/product-ts#dev:prepare']).toMatchObject({
    dependsOn: ['//#workspace:install', '//#workspace:merge'],
  });
  const root = scriptsOf('package.json');
  for (const step of ['install', 'merge'])
    expect(root[`workspace:${step}`]).toBe(
      `./libs/tools-harness-ts/workspace/step.sh ${step}`
    );
}

function checkTaskOutputGoesToOneLog(): void {
  const launcher = readFileSync(
    join(REPO_ROOT, 'apps/product-ts/scripts/dev-run.ts'),
    'utf8'
  );
  expect(launcher).toContain("'--ui=stream'");
  expect(launcher).toContain("'--log-prefix=task'");
  expect(launcher).toContain('logPath,');
}

describe('bun dev tasks', () => {
  test(
    'every process of the stack is its own persistent Turborepo task',
    checkEveryServiceIsPersistentTask
  );

  test(
    'the dev task runs alongside every service of the stack',
    checkDevTaskRunsAlongsideEveryService
  );

  test(
    'bun dev is one Turborepo run of the dev task',
    checkBunDevIsOneTurboRun
  );

  test(
    'the stack is planned only after the install and merge checks',
    checkStackPlannedAfterInstallAndMergeChecks
  );

  test(
    'task output goes to the one log, not the launch terminal',
    checkTaskOutputGoesToOneLog
  );
});
