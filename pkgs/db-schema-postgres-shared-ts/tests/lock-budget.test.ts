import { describe, expect, test } from 'bun:test';
import {
  lockBudgetDrift,
  MAX_LOCKED_REWRITE_ROWS,
  rewritesRowsUnderLock,
  tablesNeedingRowBound,
} from '@pkgs/db-schema-postgres-shared-ts/lock-budget';
import { asSchemaIdent } from '@pkgs/db-schema-root-shared-ts/index-fingerprint';
import type { ServerOperation } from '@pkgs/db-schema-root-shared-ts/operations';

const T = asSchemaIdent('entries');
const C = asSchemaIdent('label_copy');

const constant: ServerOperation = {
  kind: 'backfill',
  table: T,
  column: C,
  expression: { kind: 'boolean', value: false },
};
const computed: ServerOperation = {
  kind: 'backfill',
  table: T,
  column: C,
  expression: { kind: 'column', name: 'label' },
};
const widen: ServerOperation = { kind: 'widen_integer', table: T, column: C };
const add: ServerOperation = {
  kind: 'add_column',
  table: T,
  column: C,
  type: 'text',
};

describe('lock budget', () => {
  test('only computed backfills and integer widening rewrite rows under a lock', () => {
    expect([add, constant, computed, widen].map(rewritesRowsUnderLock)).toEqual(
      [false, false, true, true]
    );
    expect(tablesNeedingRowBound([add, constant])).toEqual([]);
    expect(tablesNeedingRowBound([computed, widen])).toEqual(['entries']);
  });

  test('a rewrite is admitted up to the budget and refused above it or when the size is unknown', () => {
    const at = new Map([['entries', MAX_LOCKED_REWRITE_ROWS]]);
    const over = new Map([['entries', MAX_LOCKED_REWRITE_ROWS + 1]]);
    expect(lockBudgetDrift([computed, widen], at)).toEqual([]);
    expect(lockBudgetDrift([computed, widen], over)).toHaveLength(2);
    expect(lockBudgetDrift([widen], new Map())).toHaveLength(1);
    expect(lockBudgetDrift([add, constant], new Map())).toEqual([]);
  });
});
