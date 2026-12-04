// @io-wall-ok filesystem environment process
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  jsonObject,
  jsonObjectFromText,
  requiredString,
  stringList,
  stringRecord,
  type TaskConfig,
  taskTable,
} from './json-shape';

type DryTask = { taskId: string; hash: string; inputs: Record<string, string> };

const ROOT_TURBO = join(import.meta.dirname, '../../../turbo.json');
const rootTurbo = jsonObjectFromText(
  readFileSync(ROOT_TURBO, 'utf8'),
  'turbo.json'
);
export const config = {
  globalEnv: stringList(rootTurbo['globalEnv'], 'turbo.json globalEnv'),
  globalPassThroughEnv: stringList(
    rootTurbo['globalPassThroughEnv'],
    'turbo.json globalPassThroughEnv'
  ),
  tasks: taskTable(rootTurbo['tasks'], 'turbo.json tasks'),
};

type RootTaskField = 'inputs' | 'outputs' | 'env';

export function rootTaskField(
  name: string,
  field: RootTaskField
): readonly string[] {
  const task: TaskConfig = present(config.tasks[name], `turbo.json ${name}`);
  return present(task[field], `turbo.json ${name}.${field}`);
}

export function fixture(): string {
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

export function dry(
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

export function firstTask(tasks: readonly DryTask[]): DryTask {
  return present(tasks[0], 'first dry-run task');
}

export function taskWhere(
  tasks: readonly DryTask[],
  what: string,
  matches: (task: DryTask) => boolean
): DryTask {
  return present(tasks.find(matches), `dry-run task ${what}`);
}

export function taskNamed(tasks: readonly DryTask[], taskId: string): DryTask {
  return taskWhere(tasks, taskId, (task) => task.taskId === taskId);
}

export function addPackageScripts(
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
