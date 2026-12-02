import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type JsonObject,
  jsonObjectFromText,
  optionalNumber,
  requiredNumber,
  stringRecord,
  type TaskTable,
  taskTable,
} from './json-shape';
import { SECRETS_RANGE_ENV } from './secrets-scan-range';
import {
  MAX_SPEC_PARTS,
  specPackages,
  specPartProblems,
} from './spec-packages';
import {
  flattenVerifyAggregators,
  MAIN_VERIFY_TASKS,
  RELEASE_JOURNEY_TASKS,
} from './turbo-ci-run';
import { readTurboTasks } from './turbo-config';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const MAX_TASK_GRAPH_STEPS = 100_000;

type Tasks = TaskTable;

function readRepoJson(path: string): JsonObject {
  return jsonObjectFromText(readFileSync(join(REPO_ROOT, path), 'utf8'), path);
}

function loadTasks(): Tasks {
  return readTurboTasks(REPO_ROOT);
}

function toolsTasks(): Tasks {
  return taskTable(
    readRepoJson('libs/tools-harness-ts/turbo.json')['tasks'],
    'libs/tools-harness-ts/turbo.json tasks'
  );
}

function loadRootScripts(): Readonly<Record<string, string>> {
  return stringRecord(
    readRepoJson('package.json')['scripts'],
    'package.json scripts'
  );
}

test('spec ownership caches the exact commit range it verifies', () => {
  expect(
    loadTasks()['@libs/tools-harness-ts#ci:spec-ownership']?.env
  ).toContain(SECRETS_RANGE_ENV);
});

function turboCiRunTaskArgs(script: string): string[] {
  const marker = 'turbo-ci-run.ts';
  const idx = script.indexOf(marker);
  expect(idx).toBeGreaterThanOrEqual(0);
  return script
    .slice(idx + marker.length)
    .trim()
    .split(/\s+/);
}

const SPEC_PART_TASKS = Array.from(
  { length: MAX_SPEC_PARTS },
  (_, index) => `test:spec:${String(index)}`
);

// regression: friends-spec-task-budget
test('slow spec suites split into independently cached parts that all gate Verification', () => {
  expectSpecParts('libs/friends-harness-ts', 19, ['friends', 'spaces']);
  expectSpecParts('pkgs/sync-engine-harness-ts', 4, ['sync-engine']);
  // regression: chess-spec-task-budget
  expectSpecParts('libs/chess-root-harness-ts', 10, ['chess']);
  // regression: games-spec-parts-exceed-capacity-pole
  expectSpecParts('libs/games-harness-ts', 164, ['games']);
});

// regression: ci-chess-board-omits-inherited-spec-inputs
test('every spec package retains its inherited runner and exact source inputs', () => {
  expect(loadTasks()['@libs/tools-harness-ts#ci:specs']?.inputs).toContain(
    '$TURBO_ROOT$/turbo.json'
  );
  for (const pkg of specPackages()) {
    const specParts = optionalNumber(
      readRepoJson(`${pkg.dir}/package.json`)['specParts'],
      `${pkg.dir} specParts`
    );
    if (specParts === undefined) continue;
    expectSpecParts(pkg.dir, specParts, pkg.specDomains);
  }
});

function expectSpecParts(
  dir: string,
  count: number,
  domains: readonly string[]
): void {
  const manifest = readRepoJson(`${dir}/package.json`);
  const specParts = requiredNumber(manifest['specParts'], `${dir} specParts`);
  expect(specParts).toBe(count);
  expect(
    specPartProblems(dir, {
      specParts,
      scripts: stringRecord(manifest['scripts'], `${dir} scripts`),
    })
  ).toEqual([]);
  const tasks = loadTasks();
  const packageTasks = taskTable(
    readRepoJson(`${dir}/turbo.json`)['tasks'],
    `${dir} turbo tasks`
  );
  const covered = new Set<string>();
  for (let part = 0; part < count; part++) {
    const task = `test:spec:${String(part)}`;
    expect(VERIFY_LEAVES).toContain(task);
    expect(tasks[task]?.outputs).toEqual([
      `.cache/harness-report/part-${String(part)}/**`,
    ]);
    expect(packageTasks[task]?.inputs).toContain('$TURBO_EXTENDS$');
    const input = `.cache/spec-inputs/part-${String(part)}.json`;
    expect(tasks[task]?.inputs).toContain(input);
    const fingerprint = stringRecord(
      readRepoJson(`${dir}/${input}`)['files'],
      `${input} files`
    );
    for (const path of Object.keys(fingerprint)) covered.add(path);
  }
  for (const domain of domains)
    expect(
      [...covered].some((path) => path.startsWith(`specs/${domain}/`))
    ).toBe(true);
}

const VERIFY_LEAVES = [
  '@libs/tools-harness-ts#verify:root-lint',
  '@libs/tools-harness-ts#ci:syncpack',
  '@libs/tools-harness-ts#ci:audit',
  '@libs/tools-harness-ts#ci:i18n',
  '@libs/tools-harness-ts#ci:agent-commands',
  '@libs/tools-harness-ts#ci:workspace-lifecycle',
  '@libs/infra-server-ts#verify:repository-policy',
  '@libs/tools-harness-ts#ci:cache-hygiene',
  '@libs/tools-harness-ts#ci:package-names',
  '@libs/tools-harness-ts#ci:technology-footprint',
  '@libs/tools-harness-ts#ci:goals',
  '@libs/tools-harness-ts#ci:specs',
  '@libs/tools-harness-ts#ci:conformance',
  '@libs/tools-harness-ts#ci:spec-ownership',
  '@pkgs/ui-root-harness-ts#ci:storybook:0',
  '@pkgs/ui-root-harness-ts#ci:storybook:1',
  '@pkgs/ui-root-harness-ts#ci:storybook:2',
  '@pkgs/ui-root-harness-ts#ci:storybook:3',
  '@pkgs/ui-root-harness-ts#ci:storybook:4',
  '@pkgs/ui-root-harness-ts#ci:storybook:5',
  '@pkgs/ui-root-harness-ts#ci:storybook:6',
  '@pkgs/ui-root-harness-ts#ci:storybook:7',
  '@pkgs/ui-root-harness-ts#ci:storybook:8',
  '@pkgs/ui-root-harness-ts#ci:storybook:9',
  '@pkgs/ui-root-harness-ts#ci:storybook:10',
  '@pkgs/ui-root-harness-ts#ci:storybook:11',
  '@pkgs/ui-root-harness-ts#ci:storybook:12',
  '@pkgs/ui-root-harness-ts#ci:storybook:13',
  'tc',
  'lint',
  'test',
  'test:contract',
  'test:contract:render',
  ...Array.from({ length: 11 }, (_, index) => `test:contract:${String(index)}`),
  ...SPEC_PART_TASKS,
  'test:unit:1',
  'test:unit:2',
  '@apps/product-ts#verify:worker-retirement',
  ...RELEASE_JOURNEY_TASKS,
  '@apps/product-ts#verify:worker-bundle',
  '@apps/product-ts#verify:rendered-worker',
  '@libs/runtime-server-ts#verify:schema-evolution',
  '@libs/tools-harness-ts#verify:actionlint',
  '@libs/tools-harness-ts#verify:brand-policy',
  '@libs/tools-harness-ts#verify:rebrand',
  '@libs/tools-harness-ts#verify:secrets',
  '@libs/tools-harness-ts#verify:workflow-security',
  'verify:board-contract',
];

function configFor(tasks: Tasks, task: string): TaskTable[string] | undefined {
  const bare = task.startsWith('^') ? task.slice(1) : task;
  if (tasks[bare] !== undefined) return tasks[bare];
  const hash = bare.indexOf('#');
  return hash > 0 ? tasks[bare.slice(hash + 1)] : undefined;
}

function bareTask(task: string): string {
  return task.startsWith('^') ? task.slice(1) : task;
}

function dependenciesOf(tasks: Tasks, bare: string): string[] {
  const owner = bare.includes('#') ? bare.slice(0, bare.indexOf('#')) : '';
  return (configFor(tasks, bare)?.dependsOn ?? []).map((dep) =>
    owner !== '' && !dep.startsWith('^') && !dep.includes('#')
      ? `${owner}#${dep}`
      : dep
  );
}

function reachableFromVerify(tasks: Tasks): ReadonlySet<string> {
  const seen = new Set<string>();
  const pending = [...VERIFY_LEAVES];
  for (
    let step = 0;
    step < MAX_TASK_GRAPH_STEPS && pending.length > 0;
    step++
  ) {
    const bare = bareTask(present(pending.pop(), 'pending verify task'));
    if (seen.has(bare)) continue;
    seen.add(bare);
    pending.push(...dependenciesOf(tasks, bare));
  }
  if (pending.length > 0)
    throw new Error('verify graph walk exceeded its step bound');
  return seen;
}

const UNCACHED_VERIFY_TASKS: Readonly<Record<string, string>> = {
  '@pkgs/ui-root-harness-ts#storybook:coverage':
    'gates with the first Storybook part in its shard; verify-storybook-stage.test.ts',
};

type RootVisit = {
  readonly task: string;
  readonly path: readonly string[];
  readonly deps: readonly string[];
  next: number;
};

function walkRootDependencies(
  root: string,
  rootDeps: (task: string) => string[],
  done: Set<string>,
  cycles: string[][]
): void {
  const stack: RootVisit[] = [];
  const enter = (task: string, path: readonly string[]): void => {
    const at = path.indexOf(task);
    if (at >= 0) cycles.push([...path.slice(at), task]);
    else if (!done.has(task))
      stack.push({ task, path, deps: rootDeps(task), next: 0 });
  };
  enter(root, []);
  for (let step = 0; step < MAX_TASK_GRAPH_STEPS && stack.length > 0; step++) {
    const frame = present(stack.at(-1), 'root visit frame');
    const dep = frame.deps[frame.next];
    if (dep === undefined) {
      stack.pop();
      done.add(frame.task);
      continue;
    }
    frame.next += 1;
    enter(dep, [...frame.path, frame.task]);
  }
  if (stack.length > 0)
    throw new Error('root task graph walk exceeded its step bound');
}

function rootTaskCycles(tasks: Tasks): string[][] {
  const roots = Object.keys(tasks).filter((task) => task.startsWith('//#'));
  const rootDeps = (task: string): string[] =>
    (tasks[task]?.dependsOn ?? []).flatMap((dep) => {
      if (dep.startsWith('^')) return [];
      const id = dep.includes('#') ? dep : `//#${dep}`;
      return tasks[id] !== undefined && id.startsWith('//#') ? [id] : [];
    });
  const cycles: string[][] = [];
  const done = new Set<string>();
  for (const root of roots) walkRootDependencies(root, rootDeps, done, cycles);
  return cycles;
}

describe('turbo verify/deploy graph invariants', () => {
  test('root-task cycle detection catches a self-dependent aggregator', () => {
    expect(rootTaskCycles({ '//#health': { dependsOn: ['health'] } })).toEqual([
      ['//#health', '//#health'],
    ]);
    expect(
      rootTaskCycles({
        '//#a': { dependsOn: ['//#b'] },
        '//#b': { dependsOn: ['a'] },
      })
    ).toEqual([['//#a', '//#b', '//#a']]);
  });

  test('sharded Verify task list is exactly the verification surface', () => {
    // regression: chessboard-consumer-gate-graph
    // regression: verify-spec-part-order
    expect(flattenVerifyAggregators(['verify'])).toEqual(VERIFY_LEAVES);
    expect(
      Object.keys(loadTasks()).some(
        (task) =>
          task.startsWith('//#verify') ||
          task.startsWith('//#ci:') ||
          task.startsWith('//#lint:root')
      )
    ).toBe(false);
  });

  test('each spec part caches only its own report bucket', () => {
    const tasks = loadTasks();
    for (const [index, task] of SPEC_PART_TASKS.entries()) {
      expect(tasks[task]?.outputs, task).toEqual([
        `.cache/harness-report/part-${String(index)}/**`,
      ]);
    }
  });

  test('all Verify tasks cache against current inputs, including fresh advisory evidence', () => {
    const tasks = loadTasks();
    const uncached = [...reachableFromVerify(tasks)].filter(
      (task) =>
        configFor(tasks, task)?.cache === false &&
        !Object.hasOwn(UNCACHED_VERIFY_TASKS, task)
    );
    expect(uncached).toEqual([]);
    expect(tasks['@libs/tools-harness-ts#ci:audit']?.inputs).toContain(
      '$TURBO_ROOT$/.cache/verify-ci/audit.json'
    );
    expect(
      readFileSync(
        join(REPO_ROOT, 'libs/tools-harness-ts/scripts/verify-plan.ts'),
        'utf8'
      )
    ).toContain('captureAudit(ROOT)');
  });
});

describe('turbo verify/deploy graph invariants', () => {
  // regression: verify-tools-external-cache-inputs
  test('configuration readers invalidate on their literal external inputs', () => {
    const testInputs = present(
      toolsTasks()['test'],
      "tools.tasks['test']"
    ).inputs;
    for (const input of [
      '$TURBO_ROOT$/.github/**',
      '$TURBO_ROOT$/specs/**',
      '$TURBO_ROOT$/apps/*/package.json',
      '$TURBO_ROOT$/libs/*/turbo.json',
    ])
      expect(testInputs).toContain(input);
    expect(
      loadTasks()['@libs/tools-harness-ts#verify:actionlint']?.inputs
    ).toContain('$TURBO_ROOT$/.github/actionlint.yaml');
  });

  // regression: verify-duration-metadata-cache-input
  // regression: ci-capacity-cache-ignores-inputs
  test('duration metadata invalidates capacity checks without invalidating product code', () => {
    const tools = toolsTasks();
    for (const task of ['src', 'tc'])
      expect(present(tools[task], 'tools.tasks[task]').inputs).toContain(
        '!scripts/verify-task-costs.json'
      );
    expect(present(tools['lint'], "tools.tasks['lint']").inputs).not.toContain(
      '!scripts/verify-task-costs.json'
    );
    expect(present(tools['test'], "tools.tasks['test']").inputs).not.toContain(
      '!scripts/verify-task-costs.json'
    );
    expect(present(tools['test'], "tools.tasks['test']").inputs).toContain(
      '$TURBO_ROOT$/docs/CI_REQUIREMENTS.md'
    );
  });
});

describe('turbo verify/deploy graph invariants', () => {
  test('package verify tasks hash every file in the package', () => {
    const tasks = loadTasks();
    for (const task of [
      'tc',
      'lint',
      'test',
      'test:contract',
      'test:contract:render',
      ...Array.from(
        { length: 11 },
        (_, index) => `test:contract:${String(index)}`
      ),
      ...SPEC_PART_TASKS,
      'verify:worker-bundle',
    ]) {
      expect(tasks[task]?.inputs?.[0], task).toBe('$TURBO_DEFAULT$');
    }
  });

  test('every package lint task hashes the shared design-system rules and presets', () => {
    const sharedInputs = [
      '$TURBO_ROOT$/libs/tools-harness-ts/scripts/design-vocabulary.ts',
      '$TURBO_ROOT$/libs/tools-harness-ts/scripts/design-composition.ts',
      '$TURBO_ROOT$/pkgs/tailwind-shared-ts/src/lint.css',
      '$TURBO_ROOT$/pkgs/tailwind-shared-ts/src/tailwind.css',
      '$TURBO_ROOT$/pkgs/ui-root-client-ts/src/theme.css',
      '$TURBO_ROOT$/pkgs/ui-root-client-ts/src/hosts.css',
    ];
    const tasks = loadTasks();
    const lintTasks = Object.entries(tasks).filter(
      ([name]) => name === 'lint' || name.endsWith('#lint')
    );

    expect(lintTasks.length).toBeGreaterThan(0);
    for (const [name, task] of lintTasks) {
      for (const input of sharedInputs) {
        expect(task.inputs, `${name} misses ${input}`).toContain(input);
      }
    }
  });

  test('numbered contract tasks inherit the contract inputs', () => {
    const contract = loadTasks()['test:contract'];
    for (let index = 0; index < 11; index += 1) {
      const name = `test:contract:${String(index)}`;
      expect(loadTasks()[name], name).toEqual(contract);
    }
  });
});

describe('turbo verify/deploy graph invariants', () => {
  test('local runners go through turbo-ci-run', () => {
    const scripts = loadRootScripts();
    for (const profile of ['release', 'nightly'])
      expect(scripts[profile === 'release' ? 'verify' : 'verify-nightly']).toBe(
        `VERIFY_PROFILE=${profile} bun run libs/secrets-server-ts/scripts/secrets-run.ts --fixture --isolated -- bun run libs/tools-harness-ts/scripts/verify-local.ts`
      );
    expect(scripts['deploy:local']).toBe('turbo run //#task:deploy:local --');
    expect(scripts['task:deploy:local']).toBe(
      'bun run apps/product-ts/scripts/release.ts'
    );
    expect(loadTasks()['//#task:deploy:local']?.dependsOn).toBeUndefined();
    expect(loadTasks()['//#task:deploy:local']?.cache).toBe(false);
    expect(turboCiRunTaskArgs(scripts['health:local'] ?? '')).toEqual([
      'health',
    ]);
    expect(scripts).not.toHaveProperty('deploy:dev');
    expect(scripts).not.toHaveProperty('deploy:prd');
    expect(scripts['health:prd']).toContain('health:local');
  });

  test('verifications run locally while health and release dispatch their workflows', () => {
    const scripts = loadRootScripts();
    const dispatch = 'libs/tools-harness-ts/scripts/workflow-remote.ts';
    for (const retired of ['check', 'check-pr', 'check-nightly', 'check:local'])
      expect(scripts[retired]).toBeUndefined();
    for (const workflow of ['health', 'deploy']) {
      expect(scripts[workflow]).toBe(`turbo run //#task:${workflow} --`);
      expect(scripts[`task:${workflow}`]).toBe(
        `bun run ${dispatch} ${workflow}`
      );
      expect(loadTasks()[`//#task:${workflow}`]?.dependsOn).toBeUndefined();
    }
    expect(scripts).not.toHaveProperty('verify:remote');
  });

  test('verification flattens to its leaves', () => {
    expect(flattenVerifyAggregators(['verify'])).toEqual(VERIFY_LEAVES);
  });

  test('bun health runs only the per-package health task', () => {
    expect(flattenVerifyAggregators(['health'])).toEqual(['health']);
  });

  // regression: deploy-health-self-cycle
  test('root tasks form no dependency cycle', () => {
    expect(rootTaskCycles(loadTasks())).toEqual([]);
  });

  test('health probes live resources: never cached, never releasing anything', () => {
    for (const name of ['health', '@apps/product-ts#health:release']) {
      const health = loadTasks()[name];
      expect(health?.cache, name).toBe(false);
      expect(health?.dependsOn, name).toBeUndefined();
    }
  });
});

describe('turbo verify/deploy graph invariants', () => {
  test('infrastructure applies after install:cli (tofu, conftest, infisical)', () => {
    const deps =
      loadTasks()['@libs/infra-server-ts#apply:foundation']?.dependsOn;
    expect(deps).toContain('@libs/tools-harness-ts#install:cli');
  });

  // regression: product-deploy-dist-race
  test('one application release goes live after its upload and the schema migration', () => {
    const tasks = loadTasks();
    expect(tasks['@apps/product-ts#release:upload']?.dependsOn).toEqual([
      'build',
    ]);
    expect(tasks['@apps/product-ts#release:prepare']?.dependsOn).toEqual([
      'release:upload',
    ]);
    expect(tasks['@apps/product-ts#release:data']?.dependsOn).toEqual([
      '@libs/runtime-server-ts#migrate:schema',
      '@libs/runtime-server-ts#migrate:packs',
      '@libs/chess-puzzle-server-ts#initialize:catalog',
      '@apps/product-api-ts#publish:permission-policy',
      '@libs/billing-server-ts#billing:sync',
    ]);
    expect(tasks['@apps/product-ts#deploy']?.dependsOn).toEqual([
      'release:prepare',
    ]);
    expect(
      tasks['@apps/product-api-ts#publish:permission-policy']?.dependsOn
    ).toEqual(['@libs/runtime-server-ts#migrate:schema']);
    expect(tasks['@libs/runtime-server-ts#migrate:indexes']?.dependsOn).toEqual(
      ['migrate:schema']
    );
    expect(tasks['@apps/product-ts#release:data']?.dependsOn).not.toContain(
      '@libs/runtime-server-ts#migrate:indexes'
    );
    expect(tasks['@libs/runtime-server-ts#release:claim']).toEqual({
      cache: false,
    });

    expect(tasks['@libs/runtime-server-ts#migrate:packs']?.dependsOn).toEqual([
      'migrate:schema',
    ]);
    expect(tasks).not.toHaveProperty('//#deploy');
    expect(tasks).not.toHaveProperty('@apps/product-api-ts#deploy');
    expect(
      tasks['@libs/runtime-server-ts#migrate:schema']?.dependsOn
    ).toBeUndefined();
    expect(
      tasks['@libs/infra-server-ts#apply:edge']?.dependsOn
    ).toBeUndefined();
  });
});

// regression: product-code-task-exceeds-leaf-target
test('all three product code-test shards keep the same complete scope in the gate', () => {
  const scripts = stringRecord(
    readRepoJson('apps/product-ts/package.json')['scripts'],
    'apps/product-ts scripts'
  );
  const first = present(scripts['test'], "scripts['test']");
  expect(first).toContain('--shard=1/3');
  for (const part of [1, 2]) {
    const task = `test:unit:${part}`;
    const body = present(scripts[task], 'scripts[task]');
    expect(body).toContain(`--shard=${part + 1}/3`);
    expect(body.replace(`--shard=${part + 1}/3`, '--shard=1/3')).toBe(first);
    expect(MAIN_VERIFY_TASKS).toContain(task);
  }
});

// regression: cold-variant-generation-inputs
test('cold feature variants wait for the generated modules their probes import', () => {
  const graph = taskTable(
    readRepoJson('libs/games-harness-ts/turbo.json')['tasks'],
    'libs/games-harness-ts/turbo.json tasks'
  );
  const dependencies = graph['generate:feature-variants']?.dependsOn;
  expect(dependencies).toContain('//#task:sounds:generate');
  expect(dependencies).toContain('//#task:tokens:generate');
  expect(dependencies).toContain('@libs/tools-harness-ts#generate:identity');
});
