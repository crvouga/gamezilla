import { expect, test } from 'bun:test';
import { applyHardLimit } from '@pkgs/sync-engine-shared-ts/apply-hard-limit';
import { hashQueryTables } from '@pkgs/sync-engine-shared-ts/canonical';

function row(id: string): { readonly id: string } {
  return { id };
}

function hashPrefix(ids: readonly string[], limit: number): string {
  return hashQueryTables(applyHardLimit({ notes: ids.map(row) }, limit));
}

test('two driver orders past the hard limit are not the same row set', () => {
  const serverDriver = ['b', 'c', 'a'];
  const clientDriver = ['a', 'c', 'b'];
  expect(hashPrefix(serverDriver, 2)).not.toBe(hashPrefix(clientDriver, 2));
});

function byId(ids: readonly string[]): string[] {
  return [...ids].sort();
}

test('sorting both driver orders by id makes the hard-limit prefix agree', () => {
  const serverDriver = ['b', 'c', 'a'];
  const clientDriver = ['a', 'c', 'b'];
  expect(hashPrefix(byId(serverDriver), 2)).toBe(
    hashPrefix(byId(clientDriver), 2)
  );
  expect(hashPrefix(serverDriver, serverDriver.length)).toBe(
    hashPrefix(clientDriver, clientDriver.length)
  );
});
