import { expect, test } from 'bun:test';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { danglingDocReferenceErrors } from './agent-text';
import { syncAgentCommands, trackedPaths } from './sync-agent-commands';

const ROOT = join(import.meta.dirname, '../../..');
const DOC_REF_TARGET = /\.(?:[cm]?[jt]sx?|grit|json)$/;

test('checked-in tree has no agent instruction files', () => {
  expect(syncAgentCommands(true)).toEqual({ errors: [], drift: [] });
});

test('checked-in non-test files contain no dangling references to removed docs', () => {
  const paths = trackedPaths(ROOT) ?? [];
  const files = paths
    .filter((path) => DOC_REF_TARGET.test(path))
    .flatMap((path) => {
      const full = join(ROOT, path);
      return lstatSync(full, { throwIfNoEntry: false })?.isFile()
        ? [{ path, text: readFileSync(full, 'utf8') }]
        : [];
    });
  expect(danglingDocReferenceErrors(files)).toEqual([]);
});
