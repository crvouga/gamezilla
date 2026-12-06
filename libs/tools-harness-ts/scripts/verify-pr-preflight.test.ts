import { describe, expect, test } from 'bun:test';
import { parseChangedFiles } from './verify-pr-preflight';

describe('verify-pr-preflight', () => {
  test('parseChangedFiles separates deletions from added, modified, and type-changed files', () => {
    const raw =
      'A\0libs/a/new.ts\0M\0libs/b/mod.ts\0T\0libs/c/link\0D\0libs/d/old.ts\0';
    expect(parseChangedFiles(raw)).toEqual({
      allChanged: [
        'libs/a/new.ts',
        'libs/b/mod.ts',
        'libs/c/link',
        'libs/d/old.ts',
      ],
      amtChanged: ['libs/a/new.ts', 'libs/b/mod.ts', 'libs/c/link'],
    });
  });

  test('parseChangedFiles handles empty diff cleanly', () => {
    expect(parseChangedFiles('')).toEqual({
      allChanged: [],
      amtChanged: [],
    });
  });
});
