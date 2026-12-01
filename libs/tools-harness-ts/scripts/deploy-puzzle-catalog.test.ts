import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readTurboTasks } from './turbo-config';

type Task = {
  readonly cache?: boolean;
  readonly dependsOn?: readonly string[];
};

const ROOT = join(import.meta.dirname, '../../..');

test('Release initializes the puzzle catalog after migration and before shipping', () => {
  const tasks: Readonly<Record<string, Task>> = readTurboTasks(ROOT);
  const initialize = tasks['@libs/chess-puzzle-server-ts#initialize:catalog'];
  expect(initialize?.cache).toBe(false);
  expect(initialize?.dependsOn).toContain(
    '@libs/runtime-server-ts#migrate:schema'
  );
  expect(tasks['@apps/product-ts#release:data']?.dependsOn).toContain(
    '@libs/chess-puzzle-server-ts#initialize:catalog'
  );
  expect(tasks['@apps/product-ts#release:prepare']?.dependsOn).not.toContain(
    '@libs/chess-puzzle-server-ts#initialize:catalog'
  );
  const { scripts } = JSON.parse(
    readFileSync(join(ROOT, 'libs/chess-puzzle-server-ts/package.json'), 'utf8')
  ) as { scripts: Record<string, string> };
  expect(scripts['initialize:catalog']).toBe(
    'bun run scripts/initialize-puzzle-catalog.ts'
  );
});
