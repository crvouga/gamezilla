import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  isString,
  objectOf,
  optional,
  parseChecked,
  recordOf,
} from './checked-shape';
import {
  packageScriptViolations,
  ROOT_TERMINAL_COMMANDS,
  rootScriptViolations,
  type TurboTasks,
  taskCachingViolations,
} from './task-runner-policy';
import { readTurboTasks } from './turbo-config';

const REPO_ROOT = join(import.meta.dirname, '../../..');

const SCRIPTS_MANIFEST = objectOf({ scripts: optional(recordOf(isString)) });

function scriptsOf(path: string): Readonly<Record<string, string>> | undefined {
  return parseChecked(
    SCRIPTS_MANIFEST,
    readFileSync(join(REPO_ROOT, path), 'utf8'),
    path
  ).scripts;
}

const TOOL = { cache: false } as const;

const ROOT_TASKS: TurboTasks = {
  '//#task:report': TOOL,
  '//#ci:audit': { inputs: [], outputs: [] },
  '//#verify': { outputs: [] },
  '@libs/runtime-server-ts#migrate': TOOL,
  lint: { inputs: [], outputs: [] },
};

const ROOT_SCRIPTS = Object.fromEntries(
  Object.keys(ROOT_TERMINAL_COMMANDS).map((name) => [name, `bun ${name}.ts`])
);

const root = (scripts: Record<string, string>) =>
  rootScriptViolations({
    scripts: { ...ROOT_SCRIPTS, ...scripts },
    tasks: ROOT_TASKS,
  });

describe('root scripts', () => {
  test('a command is a Turborepo run of its own task', () => {
    expect(
      root({
        report: 'turbo run //#task:report --',
        'task:report': 'bun run libs/tools-harness-ts/scripts/report.ts',
        'ci:audit': 'bun run libs/tools-harness-ts/scripts/ci-audit.ts',
        'db:migrate':
          'SECRETS_ENV=dev bun run libs/secrets-server-ts/scripts/secrets-run.ts -- turbo run @libs/runtime-server-ts#migrate --only --',
        lint: 'bun run libs/tools-harness-ts/scripts/turbo-ci-run.ts lint //#lint:root',
        verify: 'bun run lint',
      })
    ).toEqual([]);
  });

  test('a command that runs its program directly is refused', () => {
    expect(
      root({ report: 'bun run libs/tools-harness-ts/scripts/report.ts' })
    ).toEqual([expect.stringContaining('`report` runs outside Turborepo')]);
  });

  test('a launcher names tasks turbo.json declares', () => {
    expect(root({ report: 'turbo run //#task:missing --' })).toEqual([
      expect.stringContaining('which turbo.json does not declare'),
    ]);
  });

  test('a launcher is one turbo run, not a chain', () => {
    const [violation] = root({
      report: 'turbo run //#task:report && turbo run lint',
      'task:report': 'bun run libs/tools-harness-ts/scripts/report.ts',
    });
    expect(violation).toContain('chains commands around turbo');
  });

  test("a command's body has a launcher that runs it", () => {
    expect(
      root({ 'task:report': 'bun run libs/tools-harness-ts/scripts/report.ts' })
    ).toEqual([
      expect.stringContaining('`report` does not run `//#task:report`'),
    ]);
  });
});

describe('root scripts', () => {
  test('an alias never reaches past turbo to a task body', () => {
    expect(
      root({
        audit: 'bun run ci:audit',
        'ci:audit': 'bun run libs/tools-harness-ts/scripts/ci-audit.ts',
      })
    ).toEqual([expect.stringContaining('runs the task body `ci:audit`')]);
  });

  test('a stale terminal exception is refused', () => {
    expect(
      rootScriptViolations({ scripts: {}, tasks: ROOT_TASKS })
    ).toHaveLength(Object.keys(ROOT_TERMINAL_COMMANDS).length);
  });
});

describe('package scripts', () => {
  const pkg = (scripts: Record<string, string>) =>
    packageScriptViolations({ pkg: 'libs/example', scripts });

  test('a script body is one task', () => {
    expect(
      pkg({
        build: 'vite build && bun run scripts/build-sw.ts',
        test: 'bun test tests/a.test.ts',
        lint: 'bun run ../../libs/tools-harness-ts/scripts/lint-package.ts',
      })
    ).toEqual([]);
  });

  test('a script never runs another script', () => {
    expect(pkg({ build: 'vite build', start: 'bun run build' })).toEqual([
      expect.stringContaining('`start` runs the script `build`'),
    ]);
    expect(pkg({ build: 'bun run --cwd ../.. i18n:compile' })).toEqual([
      expect.stringContaining('another package'),
    ]);
    expect(pkg({ build: 'bun run --filter @libs/other build' })).toEqual([
      expect.stringContaining('another package'),
    ]);
  });

  test('a package-manager hook is not a dependency', () => {
    expect(pkg({ prebuild: 'echo', build: 'vite build' })).toEqual([
      expect.stringContaining('`prebuild` runs around `build`'),
    ]);
    expect(pkg({ prepack: 'bun run scripts/build.ts' })).toEqual([]);
  });

  test('processes side by side are tasks, not background jobs', () => {
    expect(pkg({ dev: 'vite & bun run scripts/api.ts & wait' })).toEqual([
      expect.stringContaining('backgrounds a process'),
    ]);
    expect(pkg({ dev: 'vite > out.log 2>&1' })).toEqual([]);
  });

  test('only the root starts turbo', () => {
    expect(pkg({ verify: 'turbo run lint' })).toEqual([
      expect.stringContaining('starts turbo'),
    ]);
  });
});

function packageScriptViolationsIn(tier: string, dir: string): string[] {
  const manifest = `${tier}/${dir}/package.json`;
  if (!existsSync(join(REPO_ROOT, manifest))) return [];
  return packageScriptViolations({
    pkg: `${tier}/${dir}`,
    scripts: scriptsOf(manifest) ?? {},
  }).map((violation) => `${tier}/${dir}: ${violation}`);
}

function repositoryPackageScriptViolations(): string[] {
  return ['apps', 'libs', 'pkgs'].flatMap((tier) =>
    readdirSync(join(REPO_ROOT, tier)).flatMap((dir) =>
      packageScriptViolationsIn(tier, dir)
    )
  );
}

describe('task caching', () => {
  test('a task is cached on purpose or not at all', () => {
    expect(
      taskCachingViolations({
        '//#task:report': { cache: false },
        '//#task:i18n:compile': { inputs: ['a.po'], outputs: ['a.ts'] },
        '//#verify': { outputs: [] },
      })
    ).toEqual([]);
    expect(taskCachingViolations({ build: { outputs: ['dist/**'] } })).toEqual([
      expect.stringContaining('`build` is cached without declaring its inputs'),
    ]);
    expect(taskCachingViolations({ build: {} })).toEqual([
      expect.stringContaining('inputs and outputs'),
    ]);
  });
});

describe('this repository', () => {
  const tasks = readTurboTasks(REPO_ROOT);
  const scripts = present(
    scriptsOf('package.json'),
    'root package.json scripts'
  );

  test('every root command goes through Turborepo', () => {
    expect(rootScriptViolations({ scripts, tasks })).toEqual([]);
    expect(taskCachingViolations(tasks)).toEqual([]);
  });

  test('no package script runs another script', () => {
    expect(repositoryPackageScriptViolations()).toEqual([]);
  });
});

describe('this repository', () => {
  const tasks = readTurboTasks(REPO_ROOT);
  const scripts = present(
    scriptsOf('package.json'),
    'root package.json scripts'
  );

  // regression: generated-source-tracked
  // regression: generated-source-script-typecheck
  test('generated source is ignored and rebuilt at install', () => {
    const ignored = readFileSync(join(REPO_ROOT, '.gitignore'), 'utf8').split(
      '\n'
    );
    const outputs = [
      'pkgs/ui-root-client-ts/src/tokens.css',
      'pkgs/ui-root-shared-ts/src/token-names.ts',
      'pkgs/sounds-shared-ts/src/sound-id.ts',
      'pkgs/sounds-shared-ts/src/sound-urls.ts',
      'pkgs/sounds-shared-ts/src/sound-volumes.ts',
      'pkgs/sounds-shared-ts/src/sound-layers.ts',
    ];
    expect(
      execFileSync('git', ['ls-files', '--', ...outputs], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      })
    ).toBe('');
    for (const output of outputs) expect(ignored).toContain(output);
    for (const id of ['//#task:tokens:generate', '//#task:sounds:generate']) {
      expect(scripts['generate']?.split(' ')).toContain(id);
      for (const output of tasks[id]?.outputs ?? []) {
        expect(ignored).toContain(output);
      }
    }
  });

  test('files generated at install are cached by what they are made from', () => {
    expect(scripts['generate']).toBe(
      'turbo run //#task:tokens:generate //#task:sounds:generate @pkgs/object-store-s3-server-ts#generate:browser @libs/infra-shared-ts#generate:infra-map //#task:i18n:compile //#task:spec:catalog //#task:research:index //#task:spec:inputs @libs/tools-harness-ts#generate:brand-artifacts @libs/observability-server-ts#generate:slo @libs/tools-harness-ts#generate:identity-agents'
    );
    for (const id of [
      '//#task:tokens:generate',
      '//#task:sounds:generate',
      '@pkgs/object-store-s3-server-ts#generate:browser',
      '@libs/infra-shared-ts#generate:infra-map',
      '@libs/tools-harness-ts#generate:brand-artifacts',
      '@libs/observability-server-ts#generate:slo',
      '//#task:i18n:compile',
      '//#task:spec:catalog',
      '//#task:research:index',
      '//#task:spec:inputs',
    ]) {
      expect(tasks[id]?.cache).toBeUndefined();
      expect(tasks[id]?.inputs?.length).toBeGreaterThan(0);
      expect(tasks[id]?.outputs?.length).toBeGreaterThan(0);
    }
  });
});

// regression: identity-agent-settings-cache
test('local agent settings are generated without caching user-authored entries', () => {
  const tasks = readTurboTasks(REPO_ROOT);
  expect(tasks['@libs/tools-harness-ts#generate:identity-agents']?.cache).toBe(
    false
  );
  expect(
    tasks['@libs/tools-harness-ts#generate:identity-agents']?.outputs ?? []
  ).toEqual([]);
});
