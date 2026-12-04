import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { jsonField, jsonRecordField, jsonString } from './json-fields';
import {
  STORYBOOK_GENERAL_PARTS,
  STORYBOOK_JOURNEY_PARTS,
  STORYBOOK_PARTS,
  STORYBOOK_TASKS,
} from './turbo-ci-run';
import { balanceShards, type VerifyTask } from './verify-shards';
import {
  executionRoots,
  publishedTasks,
  requiredTasks,
} from './verify-stage-cache';

const OWNER = '@pkgs/ui-root-harness-ts';
const UI_HARNESS = new URL(
  '../../../pkgs/ui-root-harness-ts/',
  import.meta.url
);
const JOURNEYS = "'storybook integration: quoridor overhaul (classic|hill) '";

function readHarnessJson(file: string): unknown {
  return JSON.parse(readFileSync(new URL(file, UI_HARNESS), 'utf8'));
}

function stringsIn(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function storybookTasks(
  names: readonly string[],
  config: unknown
): VerifyTask[] {
  const taskConfigs = jsonRecordField(config, 'tasks');
  return names.map((name) => ({
    taskId: `${OWNER}#${name}`,
    hash: name,
    hit: false,
    source: null,
    command: 'bun test',
    directory: 'pkgs/ui-root-harness-ts',
    seconds: 1,
    durationSource: 'fallback',
    dependencies: stringsIn(
      jsonField(jsonRecordField(taskConfigs, name), 'dependsOn')
    )
      .filter((dependency) => names.includes(dependency))
      .map((dependency) => `${OWNER}#${dependency}`),
  }));
}

function taskById(tasks: readonly VerifyTask[], taskId: string): VerifyTask {
  return present(
    tasks.find((task) => task.taskId === taskId),
    `storybook task ${taskId}`
  );
}

// regression: uncached-storybook-coverage-prerequisite
test('uncached Storybook coverage stays with its gate while units and the other browser parts restore the build', () => {
  const parts = Array.from(
    { length: STORYBOOK_PARTS },
    (_, part) => `ci:storybook:${String(part)}`
  );
  const names = ['storybook:build', 'storybook:coverage', 'test', ...parts];
  const tasks = storybookTasks(names, readHarnessJson('turbo.json'));
  const plan = balanceShards(tasks, 64, 90);
  const coverage = `${OWNER}#storybook:coverage`;
  const shard = present(
    plan.shards.find((item) =>
      item.tasks.some((task) => task.taskId === coverage)
    ),
    'plan.shards.find((item) => item.tasks.some((task) => task.taskId === coverage) )'
  );
  expect(shard.stage).toBe('verifications');
  const [first, ...rest] = parts.map((part) => `${OWNER}#${part}`);
  expect(STORYBOOK_TASKS).toEqual([present(first, 'first'), ...rest]);
  expect(shard.tasks.map((task) => task.taskId)).toContain(
    present(first, 'first')
  );
  expect(
    requiredTasks(plan, [taskById(tasks, present(first, 'first'))]).map(
      (task) => task.taskId
    )
  ).toContain(coverage);
  // regression: cached-storybook-consumer-false-timeout
  const warm = tasks.map((task) => ({
    ...task,
    cacheable: task.taskId !== coverage,
    hit: task.taskId !== coverage,
  }));
  expect(executionRoots(warm).map((task) => task.taskId)).toEqual([
    coverage,
    present(first, 'first'),
  ]);
  for (const part of rest)
    expect(
      requiredTasks(plan, [taskById(tasks, part)]).map((task) => task.taskId)
    ).toEqual([`${OWNER}#storybook:build`]);
  expect(publishedTasks(plan, shard).map((task) => task.taskId)).not.toContain(
    coverage
  );
  expect(
    requiredTasks(plan, [taskById(tasks, `${OWNER}#test`)]).map(
      (task) => task.taskId
    )
  ).toEqual([`${OWNER}#storybook:build`]);
  expect(plan.shards.flatMap((item) => item.tasks)).toHaveLength(names.length);
});

function expectPartScript(script: string, part: number): void {
  if (part < STORYBOOK_GENERAL_PARTS) {
    expect(script).toContain(`--grep-invert ${JOURNEYS}`);
    expect(script).toContain(
      `--shard=${String(part + 1)}/${String(STORYBOOK_GENERAL_PARTS)}`
    );
    return;
  }
  expect(script).toContain(`--grep ${JOURNEYS}`);
  expect(script).toContain(
    `--shard=${String(part - STORYBOOK_GENERAL_PARTS + 1)}/${String(STORYBOOK_JOURNEY_PARTS)}`
  );
}

// regression: storybook-part-exceeds-release-task-budget
test('every Storybook part is a script and a task that runs its own shard', () => {
  const scripts =
    jsonRecordField(readHarnessJson('package.json'), 'scripts') ?? {};
  const tasks = jsonRecordField(readHarnessJson('turbo.json'), 'tasks') ?? {};
  const parts = Object.keys(scripts).filter((name) =>
    name.startsWith('ci:storybook:')
  );
  expect(parts).toHaveLength(STORYBOOK_PARTS);
  for (let part = 0; part < STORYBOOK_PARTS; part++) {
    const name = `ci:storybook:${String(part)}`;
    expectPartScript(jsonString(scripts[name]) ?? '', part);
    expect(tasks[name]).toBeDefined();
  }
});
