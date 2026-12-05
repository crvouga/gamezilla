import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { parseChecked } from './checked-shape';
import { MAX_CONTRACT_PARTS } from './spec-constants';
import { MAIN_VERIFY_TASKS } from './turbo-ci-run';
import {
  loadTasks,
  PACKAGE_SCRIPTS,
  PACKAGE_TURBO,
  readText,
  SPEC_PART_TASKS,
} from './turbo-task-graph';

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
        { length: MAX_CONTRACT_PARTS },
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
});

describe('turbo verify/deploy graph invariants', () => {
  test('infrastructure applies after install:cli (tofu, conftest)', () => {
    const deps =
      loadTasks()['@libs/infra-server-ts#apply:foundation']?.dependsOn;
    expect(deps).toContain('@libs/tools-harness-ts#install:cli');
  });
});

describe('turbo verify/deploy graph invariants', () => {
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
  const scripts = parseChecked(
    PACKAGE_SCRIPTS,
    readText('apps/product-ts/package.json'),
    'apps/product-ts/package.json'
  );
  const first = present(scripts.scripts['test'], 'product-ts test script');
  expect(first).toContain('--shard=1/3');
  for (const part of [1, 2]) {
    const task = `test:unit:${part}`;
    const body = present(scripts.scripts[task], task);
    expect(body).toContain(`--shard=${part + 1}/3`);
    expect(body.replace(`--shard=${part + 1}/3`, '--shard=1/3')).toBe(first);
    expect(MAIN_VERIFY_TASKS).toContain(task);
  }
});

// regression: cold-variant-generation-inputs
test('cold feature variants wait for the generated modules their probes import', () => {
  const graph = parseChecked(
    PACKAGE_TURBO,
    readText('libs/games-harness-ts/turbo.json'),
    'libs/games-harness-ts/turbo.json'
  );
  const dependencies = graph.tasks['generate:feature-variants']?.dependsOn;
  expect(dependencies).toContain('//#task:sounds:generate');
  expect(dependencies).toContain('//#task:tokens:generate');
  expect(dependencies).toContain('@libs/tools-harness-ts#generate:identity');
});
