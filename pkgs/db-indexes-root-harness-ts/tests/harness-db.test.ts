import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/db-indexes-root-harness-ts/clock';
import { HarnessDb } from '@pkgs/db-indexes-root-harness-ts/db';
import { ownedIndexName } from '@pkgs/db-indexes-root-shared-ts/naming';
import type {
  IndexDefinition,
  PlanAction,
} from '@pkgs/db-indexes-root-shared-ts/types';

function def(table: string, col: string): IndexDefinition {
  return {
    table,
    columns: [{ name: col, order: 'asc' }],
    include: [],
    predicate: null,
  };
}

async function createThenIntrospectOwnedIndex(): Promise<void> {
  const clock = createHarnessClock(0);
  const db = new HarnessDb({
    clock,
    tables: [{ name: 'notes', estimatedRows: 50_000 }],
  });
  const definition = def('notes', 'user_id');
  const name = ownedIndexName(definition);
  const result = await db.execute(
    {
      kind: 'create',
      name,
      definition,
      estimatedMs: 100,
      table: 'notes',
      priority: 1,
    },
    10_000
  );
  expect(result.status).toBe('ok');
  const indexes = await db.introspectIndexes();
  expect(indexes.some((i) => i.name === name && i.isOwned)).toBe(true);
}

async function executeRefusesNonOwnedName(): Promise<void> {
  const clock = createHarnessClock(0);
  const db = new HarnessDb({ clock, tables: [] });
  const action: PlanAction = {
    kind: 'drop',
    name: ownedIndexName(def('notes', 'user_id')),
    definition: null,
    estimatedMs: 10,
    table: 'notes',
    priority: 0,
  };
  // Swap in a db-schema name after construction: the guard under test is
  // the runtime owned-name check inside execute, not the static type.
  Object.assign(action, { name: 'ix_notes_deadbeef' });
  let threw = false;
  try {
    await db.execute(action, 10_000);
  } catch {
    threw = true;
  }
  expect(threw).toBe(true);
}

async function evaluateCandidatesReturnsImprovements(): Promise<void> {
  const clock = createHarnessClock(0);
  const db = new HarnessDb({
    clock,
    tables: [{ name: 'notes', estimatedRows: 50_000 }],
    defaultImprovement: 8,
  });
  const definition = def('notes', 'user_id');
  const name = ownedIndexName(definition);
  const evals = await db.evaluateCandidates(
    [],
    [
      {
        definition,
        name,
        sourceQuery: 'q',
        sourceStatementIndex: 0,
        weight: 1,
      },
    ]
  );
  expect(present(evals[0], 'evals[0]').improvement).toBe(8);
}

describe('HarnessDb', () => {
  test('create then introspect owned index', createThenIntrospectOwnedIndex);
  test('execute refuses non-owned name', executeRefusesNonOwnedName);
  test(
    'evaluateCandidates returns improvements',
    evaluateCandidatesReturnsImprovements
  );
});
