import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  arrayOf,
  isString,
  objectOf,
  optional,
  parseChecked,
  recordOf,
} from './checked-shape';
import { flattenVerifyAggregators } from './turbo-ci-run';
import {
  configFor,
  loadRootScripts,
  loadTasks,
  reachableFromVerify,
  readText,
  rootTaskCycles,
  SPEC_PART_TASKS,
  UNCACHED_VERIFY_TASKS,
  VERIFY_LEAVES,
} from './turbo-task-graph';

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
});

describe('turbo verify/deploy graph invariants', () => {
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
    expect(readText('libs/tools-harness-ts/scripts/verify-plan.ts')).toContain(
      'captureAudit(ROOT)'
    );
  });

  // regression: verify-tools-external-cache-inputs
  test('configuration readers invalidate on their literal external inputs', () => {
    const tools = parseChecked(
      objectOf({
        tasks: objectOf({ test: objectOf({ inputs: arrayOf(isString) }) }),
      }),
      readText('libs/tools-harness-ts/turbo.json'),
      'libs/tools-harness-ts/turbo.json'
    );
    for (const input of [
      '$TURBO_ROOT$/.github/**',
      '$TURBO_ROOT$/specs/**',
      '$TURBO_ROOT$/apps/*/package.json',
      '$TURBO_ROOT$/libs/*/turbo.json',
    ])
      expect(tools.tasks.test.inputs).toContain(input);
    expect(
      loadTasks()['@libs/tools-harness-ts#verify:actionlint']?.inputs
    ).toContain('$TURBO_ROOT$/.github/actionlint.yaml');
  });
});

describe('turbo verify/deploy graph invariants', () => {
  // regression: verify-duration-metadata-cache-input
  // regression: ci-capacity-cache-ignores-inputs
  test('duration metadata invalidates capacity checks without invalidating product code', () => {
    const tools = parseChecked(
      objectOf({
        tasks: recordOf(objectOf({ inputs: optional(arrayOf(isString)) })),
      }),
      readText('libs/tools-harness-ts/turbo.json'),
      'libs/tools-harness-ts/turbo.json'
    );
    for (const task of ['src', 'tc'])
      expect(present(tools.tasks[task], task).inputs).toContain(
        '!scripts/verify-task-costs.json'
      );
    expect(present(tools.tasks['lint'], 'lint').inputs).not.toContain(
      '!scripts/verify-task-costs.json'
    );
    expect(present(tools.tasks['test'], 'test').inputs).not.toContain(
      '!scripts/verify-task-costs.json'
    );
    expect(present(tools.tasks['test'], 'test').inputs).toContain(
      '$TURBO_ROOT$/docs/CI_REQUIREMENTS.md'
    );
  });
});

describe('turbo verify/deploy graph invariants', () => {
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
