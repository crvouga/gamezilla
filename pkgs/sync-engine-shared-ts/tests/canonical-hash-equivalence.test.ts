import { expect, test } from 'bun:test';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { hashQueryTables } from '@pkgs/sync-engine-shared-ts/canonical';
import { sqliteWireValue } from '@pkgs/sync-engine-shared-ts/sqlite-wire-value';
import fc from 'fast-check';

function referenceStoredRow(row: Readonly<Record<string, unknown>>): string {
  const out: Record<string, string | null> = Object.create(null);
  for (const key of Object.keys(row).sort()) {
    const v = row[key];
    if (v === undefined) continue;
    const stored = sqliteWireValue(v);
    out[key] = stored === null ? null : String(stored);
  }
  return JSON.stringify(out);
}

function referenceHashQueryTables(
  tables: Readonly<Record<string, readonly Record<string, unknown>[]>>
): string {
  const parts: string[] = ['hqtv2'];
  for (const name of Object.keys(tables).sort()) {
    parts.push(name);
    const rows = [...(tables[name] ?? [])].sort((a, b) => {
      const aid = String(a['id'] ?? '');
      const bid = String(b['id'] ?? '');
      return aid < bid ? -1 : aid > bid ? 1 : 0;
    });
    parts.push(String(rows.length));
    for (const row of rows) parts.push(referenceStoredRow(row));
  }
  return bytesToHex(sha256(utf8ToBytes(parts.join('\0'))));
}

test('streaming hashQueryTables matches reference on tricky edge cases', () => {
  const tables: Record<string, Record<string, unknown>[]> = {
    empty: [],
    blankRow: [{ a: undefined }, {}],
    numericKeys: [
      { id: '1', '10': 'ten', '2': 'two', '0': 'zero', name: 'x' },
      { id: '2', z: 'last', a: 'first', '10': undefined },
    ],
    unicodeAndEscapes: [
      {
        id: 'u1',
        quote: 'a"b\\c\nd\te',
        emoji: '🧩🚀👨‍👩‍👧‍👦',
        cjk: 'こんにちは世界',
        ctrl: '\u0000\u0007\u001f',
        flag: true,
        count: 42,
        blank: null,
        long: 'x'.repeat(20_000),
      },
    ],
  };
  expect(hashQueryTables(tables)).toBe(referenceHashQueryTables(tables));
});

test('streaming hashQueryTables matches reference for arbitrary table payloads', async () => {
  const cellArb = fc.oneof(
    fc.constant(undefined),
    fc.constant(null),
    fc.boolean(),
    fc.integer({ min: -10_000, max: 10_000 }),
    fc.string({ maxLength: 64 })
  );
  const rowArb = fc.dictionary(
    fc.oneof(
      fc.constantFrom('id', '0', '2', '10', 'a', 'b', 'quote'),
      fc.string({ maxLength: 12 })
    ),
    cellArb,
    { maxKeys: 10 }
  );
  const tablesArb = fc.dictionary(
    fc.string({ minLength: 1, maxLength: 12 }),
    fc.array(rowArb, { maxLength: 20 }),
    { maxKeys: 6 }
  );
  await assertProperty(
    'streaming hashQueryTables equals reference digest',
    fc.property(tablesArb, (tables) => {
      expect(hashQueryTables(tables)).toBe(referenceHashQueryTables(tables));
    })
  );
});
