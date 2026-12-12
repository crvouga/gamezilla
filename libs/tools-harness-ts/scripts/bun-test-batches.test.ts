import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  batchArguments,
  missingTestPackages,
  testBatches,
} from './bun-test-batches';
import { jsonField, jsonRecordField } from './json-fields';
import type { PlannedTask } from './turbo-preflight';
import {
  BATCH_ENV,
  BATCH_ID,
  configureBatches,
  unitAssignments,
} from './unit-batch';
import { readPlanContext } from './verify-plan-shape';
import { assignedTests } from './verify-unit-batches';

const plain = (directory: string) => ({ directory, command: 'bun test tests' });
const clock = plain('pkgs/clock-shared-ts');
const equal = plain('pkgs/equal-shared-ts');
const task = (directory: string): PlannedTask => ({
  taskId: '@' + directory + '#test',
  hash: '1234567890abcdef',
  hit: false,
  source: null,
  dependencies: [],
});

test('one isolated Bun worker serves compatible packages with exact directory filters', () => {
  const groups = testBatches([
    clock,
    equal,
    plain('libs/game-session-formal-harness-ts'),
    { ...equal, command: 'bun test --preload custom tests' },
  ]);
  expect(groups).toHaveLength(3);
  expect(groups[0]).toEqual([clock, equal]);
  expect(batchArguments([clock, equal], 'cases.xml')).toEqual([
    'test',
    '--isolate',
    '--reporter=junit',
    '--reporter-outfile=cases.xml',
    './pkgs/clock-shared-ts/tests/',
    './pkgs/equal-shared-ts/tests/',
  ]);
  expect(() =>
    batchArguments([clock, plain('../outside')], 'out.xml')
  ).toThrow();
});

test('a green process cannot hide a missing package', () => {
  const xml =
    '<testsuites><testsuite file="pkgs/clock-shared-ts/tests/clock.test.ts"><testcase name="ticks"/></testsuite></testsuites>';
  expect(missingTestPackages([clock, equal], xml)).toEqual([equal.directory]);
  expect(missingTestPackages([clock, equal], '')).toHaveLength(2);
});

test('batch membership retains every original task hash through the shard handoff', () => {
  const tasks = [task(clock.directory), task(equal.directory)];
  const { ids, slots } = unitAssignments(tasks);
  expect(ids.size).toBe(2);
  const env: NodeJS.ProcessEnv = {};
  const context = readPlanContext(
    JSON.stringify({
      unitBatches: slots,
      platformKey: 'key',
      secretsRange: 'range',
    })
  );
  expect(() =>
    readPlanContext(JSON.stringify({ ...context, unitBatches: [null] }))
  ).toThrow('Invalid Verify plan context');
  const names = configureBatches(context.unitBatches ?? [], env);
  expect(names).toEqual([BATCH_ID + '0']);
  expect(assignedTests(names, env)).toEqual(
    new Map(tasks.map((item) => [item.taskId, item.hash]))
  );
  expect(() => assignedTests(names, {})).toThrow();
  expect(() => assignedTests([...names, ...names], env)).toThrow('Duplicate');
});

test('cache hits, disabled caches, generated prerequisites and dependent tasks stay out of shared workers', () => {
  const base = task(equal.directory);
  for (const other of [
    { ...base, hit: true },
    { ...base, cacheable: false },
    { ...base, dependencies: ['example#build'] },
  ]) {
    expect(unitAssignments([task(clock.directory), other]).slots).toEqual([]);
  }
  expect(
    unitAssignments([
      task(clock.directory),
      base,
      { ...base, taskId: 'consumer#test:spec', dependencies: [base.taskId] },
    ]).slots
  ).toEqual([]);
});

test('every shared Turbo task hashes its own member list and test runtime inputs', () => {
  const config: unknown = JSON.parse(
    readFileSync(join(import.meta.dirname, '../turbo.json'), 'utf8')
  );
  const assignments = configureBatches(['a', 'b', 'c', 'd'], {});
  for (const [i, name] of assignments.entries()) {
    const definition = jsonRecordField(config, 'tasks')?.[
      name.slice(name.indexOf('#') + 1)
    ];
    expect(jsonField(definition, 'env')).toContain(BATCH_ENV + i);
    expect(jsonField(definition, 'inputs')).toContain(
      'scripts/bun-test-batches.ts'
    );
  }
});

test('shared Bun runs both packages in one PID, isolates globals and propagates failures', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'shared-bun-'));
  try {
    const report = join(cwd, 'results.xml');
    const packages = [clock, equal];
    const run = () =>
      Bun.spawnSync([process.execPath, ...batchArguments(packages, report)], {
        cwd,
      });
    for (const item of packages) {
      const dir = join(cwd, item.directory, 'tests');
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, 'case.test.js'),
        `
    import {expect,test} from 'bun:test';
    test('fresh',async()=>{
     expect(globalThis.leaked).toBeUndefined();
     globalThis.leaked=true;
     await Bun.write(import.meta.dir+'/pid',String(process.pid));
    });
   `
      );
    }
    const result = run();
    expect(result.exitCode).toBe(0);
    expect(missingTestPackages(packages, readFileSync(report, 'utf8'))).toEqual(
      []
    );
    for (const item of packages)
      expect(readFileSync(join(cwd, item.directory, 'tests/pid'), 'utf8')).toBe(
        String(result.pid)
      );
    writeFileSync(
      join(cwd, equal.directory, 'tests/fail.test.js'),
      "import {test} from 'bun:test';test('fails',()=>{throw Error('fail')})"
    );
    expect(run().exitCode).toBe(1);
  } finally {
    removeTree(cwd);
  }
});

test('expensive DOM setup stays package-local and instrumented Solid retains its coverage denominator', () => {
  const directory = 'libs/auth-client-ts';
  const command = jsonRecordField(
    JSON.parse(
      readFileSync(
        join(import.meta.dirname, '../../..', directory, 'package.json'),
        'utf8'
      )
    ),
    'scripts'
  )?.['test'];
  if (typeof command !== 'string') throw new Error('Missing Solid test');
  const solid = [
    { directory, command },
    { directory: 'libs/profile-client-ts', command },
  ];
  expect(testBatches(solid)).toHaveLength(1);
  expect(testBatches([...solid, clock, equal], true)).toHaveLength(3);
  expect(
    unitAssignments(solid.map((item) => task(item.directory))).slots
  ).toEqual([]);
});
