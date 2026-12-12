import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { ident, idents } from '@pkgs/sql-root-shared-ts/sql';

function useThrowingCrashHandler(): void {
  let dispose: (() => void) | undefined;
  beforeAll(() => {
    dispose = assert.registerCrashHandler({
      priority: 5,
      match: () => true,
      crash(message, context) {
        const error = new Error(message);
        Object.assign(error, { context });
        throw error;
      },
    });
  });
  afterAll(() => {
    dispose?.();
  });
}

useThrowingCrashHandler();

describe('ident and idents', () => {
  test('ident accepts one identifier or alias.identifier', () => {
    expect(ident('books').sql).toBe('books');
    expect(ident('g.id').sql).toBe('g.id');
  });

  test('idents joins static names', () => {
    expect(idents(['id', 'title']).sql).toBe('id, title');
  });

  test('idents rejects an empty list and a bad identifier', () => {
    expect(() => idents([])).toThrow();
    expect(() => idents(['id', 'bad-name'])).toThrow();
    expect(() => ident('users;drop')).toThrow();
  });
});
