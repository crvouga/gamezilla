import { describe, expect, test } from 'bun:test';
import {
  CORE_TABLES,
  type DatabaseSnapshot,
  restoreProblems,
} from '@libs/infra-server-ts/restore-drill';

import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const CORE = ['auth_users', 'spaces'];

const production: DatabaseSnapshot = {
  tables: ['auth_users', 'spaces', 'notifications', 'added_after_backup'],
  rows: {
    auth_users: { total: 120, createdBefore: 100 },
    spaces: { total: 12, createdBefore: 10 },
  },
};

const honestCopy: DatabaseSnapshot = {
  tables: ['auth_users', 'spaces', 'notifications'],
  rows: {
    auth_users: { total: 100, createdBefore: 100 },
    spaces: { total: 10, createdBefore: 10 },
  },
};

function coreRowsAt(
  count: number
): Record<string, { total: number; createdBefore: number }> {
  return Object.fromEntries(
    CORE_TABLES.map((table) => [table, { total: count, createdBefore: count }])
  );
}

function rejectsCompleteLoss(lost: string, count: number): void {
  const rows = coreRowsAt(count);
  const problems = restoreProblems({
    production: { tables: CORE_TABLES, rows },
    restored: {
      tables: CORE_TABLES,
      rows: { ...rows, [lost]: { total: 0, createdBefore: 0 } },
    },
  });
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain(lost);
}

describe('the restore drill verdict', () => {
  test('losing all rows in any required recovery table is detected', () => {
    assertProperty(
      'every required recovery table rejects complete data loss',
      fc.property(
        fc.constantFrom(...CORE_TABLES),
        fc.integer({ min: 1, max: 1000000 }),
        rejectsCompleteLoss
      )
    );
  });

  // regression: restore-drill-ignores-saved-progress
  test('losing every saved puzzle position fails even when accounts and catalog survive', () => {
    const rows = Object.fromEntries(
      [...CORE_TABLES, 'puzzle_content_positions'].map((table) => [
        table,
        { total: 1, createdBefore: 1 },
      ])
    );
    const tables = Object.keys(rows);
    expect(
      restoreProblems({
        production: { tables, rows },
        restored: {
          tables,
          rows: {
            ...rows,
            puzzle_content_positions: { total: 0, createdBefore: 0 },
          },
        },
      })
    ).toContain(
      "the copy's puzzle_content_positions is empty, but production held 1 rows created before the backup started"
    );
  });
});

describe('the restore drill verdict: copies', () => {
  test('an honest copy passes, though production grew and gained a table since', () => {
    expect(
      restoreProblems({ production, restored: honestCopy, coreTables: CORE })
    ).toEqual([]);
  });

  test('a copy that holds no tables fails', () => {
    expect(
      restoreProblems({
        production,
        restored: { tables: [], rows: {} },
        coreTables: CORE,
      })
    ).toEqual(['the copy holds no tables']);
  });

  test('a core table missing from the copy fails', () => {
    expect(
      restoreProblems({
        production,
        restored: {
          tables: ['auth_users', 'notifications'],
          rows: { auth_users: { total: 100, createdBefore: 100 } },
        },
        coreTables: CORE,
      })
    ).toEqual(['the copy lacks table spaces']);
  });

  test('an empty core table fails when production held rows from before the backup', () => {
    expect(
      restoreProblems({
        production,
        restored: {
          ...honestCopy,
          rows: { ...honestCopy.rows, spaces: { total: 0, createdBefore: 0 } },
        },
        coreTables: CORE,
      })
    ).toEqual([
      "the copy's spaces is empty, but production held 10 rows created before the backup started",
    ]);
  });
});

describe('the restore drill verdict: table shape', () => {
  test('an empty core table passes when production had none before the backup either', () => {
    expect(
      restoreProblems({
        production: {
          ...production,
          rows: { ...production.rows, spaces: { total: 3, createdBefore: 0 } },
        },
        restored: {
          ...honestCopy,
          rows: { ...honestCopy.rows, spaces: { total: 0, createdBefore: 0 } },
        },
        coreTables: CORE,
      })
    ).toEqual([]);
  });

  test('a copy with more rows than production is not its copy', () => {
    expect(
      restoreProblems({
        production,
        restored: {
          ...honestCopy,
          rows: {
            ...honestCopy.rows,
            auth_users: { total: 121, createdBefore: 121 },
          },
        },
        coreTables: CORE,
      })
    ).toEqual([
      "the copy's auth_users has 121 rows, more than production's 120: production never removes a row, so this is not its copy",
    ]);
  });

  test('a table production does not have means another database was restored', () => {
    expect(
      restoreProblems({
        production,
        restored: { ...honestCopy, tables: [...honestCopy.tables, 'orders'] },
        coreTables: CORE,
      })
    ).toEqual([
      'the copy has table orders, which production does not: it is not a copy of this database',
    ]);
  });
});

describe('the restore drill verdict: core tables', () => {
  test('a core table that was not read is a failure, not a pass', () => {
    expect(
      restoreProblems({
        production: { ...production, rows: {} },
        restored: honestCopy,
        coreTables: ['spaces'],
      })
    ).toEqual(["production's spaces was not read"]);
  });

  test('the core tables are what people keep', () => {
    expect(CORE_TABLES).toEqual([
      'auth_users',
      'profile',
      'spaces',
      'chess_puzzles',
      'puzzle_content_attempts',
      'puzzle_content_positions',
      'puzzle_content_completions',
      'profile_deletion_receipts',
      'profile_account_privacy',
    ]);
  });
});
