import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boundedWalk } from '@pkgs/async-root-shared-ts/bounded-iteration';

const HARNESS = join(import.meta.dirname, '..');
const SOURCES = /\.(?:[cm]?tsx?)$/;
const COMPARISON =
  /toHaveScreenshot|toMatchSnapshot|toMatchInlineSnapshot|snapshotPathTemplate/;
const SAME_RUN = join('tests', 'storybook', 'font-readiness.checks.ts');
const MAX_DIRECTORIES = 10_000;

function entriesOf(directory: string) {
  return readdirSync(directory, { withFileTypes: true });
}

function subdirectoriesOf(directory: string): string[] {
  return entriesOf(directory)
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(directory, entry.name));
}

function sources(directory: string): string[] {
  const found: string[] = [];
  const collect = (current: string) => {
    for (const entry of entriesOf(current)) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) continue;
      if (SOURCES.test(entry.name) && path !== import.meta.path)
        found.push(path);
    }
  };
  const outcome = boundedWalk(
    [directory],
    subdirectoriesOf,
    collect,
    MAX_DIRECTORIES
  );
  if (!outcome.complete)
    throw new Error(`Source walk exceeded ${MAX_DIRECTORIES} directories`);
  return found;
}

test('no browser check compares a story against a stored picture', () => {
  const comparing = ['storybook', 'tests']
    .flatMap((directory) => sources(join(HARNESS, directory)))
    .filter((path) => !path.endsWith(SAME_RUN))
    .filter((path) => COMPARISON.test(readFileSync(path, 'utf8')));
  expect(comparing).toEqual([]);
});
