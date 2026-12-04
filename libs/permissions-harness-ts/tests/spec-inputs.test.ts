import { expect, test } from 'bun:test';
import { join } from 'node:path';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function testTaskInputs(config: unknown): unknown {
  const tasks = isRecord(config) ? config['tasks'] : undefined;
  const task = isRecord(tasks) ? tasks['test'] : undefined;
  return isRecord(task) ? task['inputs'] : undefined;
}

// regression: permissions-harness-spec-inputs-unhashed
test('the specs the permission tests read are inputs of their test task', async () => {
  const config: unknown = await Bun.file(
    join(import.meta.dir, '../turbo.json')
  ).json();
  expect(testTaskInputs(config)).toEqual(
    expect.arrayContaining([
      '$TURBO_EXTENDS$',
      '$TURBO_ROOT$/specs/conformance.yaml',
      '$TURBO_ROOT$/specs/*/*.dmn',
    ])
  );
});
