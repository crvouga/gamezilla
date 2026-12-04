import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';

const root = join(import.meta.dirname, '../../..');

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

function taskInputs(tasks: Record<string, unknown>, name: string): string[] {
  const task = tasks[name];
  if (!isRecord(task) || !isStringArray(task['inputs'])) {
    throw new Error(`turbo task ${name} needs string inputs`);
  }
  return task['inputs'];
}

test('Storybook tasks hash every discovered story owner', () => {
  const tasks = [
    ['pkgs/ui-root-harness-ts/turbo.json', 'storybook:build'],
    ['pkgs/ui-codegen-server-ts/turbo.json', 'inventory'],
  ] as const;
  const stories = [
    ...new Bun.Glob('{pkgs,libs}/*-client-ts/src/**/*.stories.tsx').scanSync({
      cwd: root,
    }),
  ].map(slashPath);
  for (const [file, name] of tasks) {
    const parsed: unknown = JSON.parse(readFileSync(join(root, file), 'utf8'));
    if (!isRecord(parsed) || !isRecord(parsed['tasks'])) {
      throw new Error(`${file} is not a turbo config`);
    }
    const turboTasks = parsed['tasks'];
    const globs = taskInputs(turboTasks, name)
      .filter((input) => input.startsWith('$TURBO_ROOT$/'))
      .map((input) => new Bun.Glob(input.slice('$TURBO_ROOT$/'.length)));
    for (const story of stories) {
      if (
        file.startsWith('pkgs/ui-root-harness-ts/') &&
        story.startsWith('pkgs/ui-root-harness-ts/')
      )
        continue;
      expect(
        globs.some((glob) => glob.match(story)),
        `${file}#${name}: name the new story owner in task inputs: ${story}`
      ).toBe(true);
    }
  }
});
