import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import {
  hashQueryTables,
  sha256Hex,
} from '@pkgs/sync-engine-shared-ts/canonical';
import { sqliteWireValue } from '@pkgs/sync-engine-shared-ts/sqlite-wire-value';
import fc from 'fast-check';

function rowIdOrder(a: Record<string, unknown>, b: Record<string, unknown>) {
  const left = String(a['id'] ?? '');
  const right = String(b['id'] ?? '');
  return left < right ? -1 : left > right ? 1 : 0;
}

function storedForm(row: Record<string, unknown>): string {
  const entries = Object.keys(row)
    .sort()
    .filter((key) => row[key] !== undefined)
    .map((key) => {
      const value = sqliteWireValue(row[key]);
      return [key, value === null ? null : String(value)] as const;
    });
  return JSON.stringify(Object.fromEntries(entries));
}

function tableParts(table: string, rows: Record<string, unknown>[]): string[] {
  const sorted = [...rows].sort(rowIdOrder);
  return [table, String(sorted.length), ...sorted.map(storedForm)];
}

function originalHash(tables: Record<string, Record<string, unknown>[]>) {
  const parts = ['hqtv2'];
  for (const table of Object.keys(tables).sort()) {
    parts.push(...tableParts(table, present(tables[table], 'tables[table]')));
  }
  return sha256Hex(parts.join('\0'));
}

test('instrumented hashing preserves the wire format without mutating rows', async () => {
  await assertProperty(
    'instrumented hashes retain their exact wire representation',
    fc.asyncProperty(
      fc.array(fc.record({ id: fc.string(), value: fc.jsonValue() }), {
        maxLength: 40,
      }),
      async (rows) => {
        const before = JSON.stringify(rows);
        const tables = { notes: rows };
        expect(hashQueryTables(tables)).toBe(originalHash(tables));
        expect(JSON.stringify(rows)).toBe(before);
      }
    )
  );
});
