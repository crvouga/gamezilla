import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { TASK_TOOLCHAINS, toolchainsFor } from './task-toolchains';

const ROOT = join(import.meta.dirname, '../../..');

test('a task that needs a pinned toolchain is paired with it, and nothing else is', () => {
  expect(toolchainsFor(['@libs/x#test'])).toEqual([]);
  expect(
    toolchainsFor(['@pkgs/db-schema-root-harness-ts#test']).map(
      (e) => e.directory
    )
  ).toEqual(['pkgs/db-schema-root-harness-ts']);
  expect(
    toolchainsFor(['@pkgs/room-formal-harness-ts#test']).map((e) => e.directory)
  ).toEqual(['pkgs/room-formal-harness-ts']);
  expect(
    toolchainsFor(['@pkgs/room-formal-harness-ts#formal-nightly']).map(
      (e) => e.tools
    )
  ).toEqual([['http:apalache', 'java']]);
});

test('every toolchain directory pins its tools', () => {
  for (const entry of TASK_TOOLCHAINS)
    expect(existsSync(join(ROOT, entry.directory, 'mise.toml'))).toBe(true);
});
