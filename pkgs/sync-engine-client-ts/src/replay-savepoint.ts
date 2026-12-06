import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import { raw } from '@pkgs/sql-root-shared-ts/sql';
import { isMutationError } from '@pkgs/sync-engine-shared-ts/failures';

type Replay = (db: SqlTx) => Promise<void>;

const MAX_REDO_STATEMENTS = 128;
const MUTATING_SQL = /\b(INSERT|UPDATE|DELETE|REPLACE)\b/i;

type SavepointState = {
  open: boolean;
  readonly redo: Array<() => Promise<unknown>>;
  readonly record: SqlTx;
};

async function replayOneWrite(
  tx: SqlTx,
  write: Replay,
  state: SavepointState
): Promise<void> {
  if (!state.open) {
    await tx.run(raw('SAVEPOINT sync_engine_rebase'));
    state.open = true;
  }
  const start = state.redo.length;
  let refused = false;
  try {
    await write(state.record);
  } catch (error) {
    if (!isMutationError(error)) throw error;
    await tx.run(raw('ROLLBACK TO SAVEPOINT sync_engine_rebase'));
    state.redo.length = start;
    for (const statement of state.redo) await statement();
    refused = true;
  }
  if (refused || state.redo.length >= MAX_REDO_STATEMENTS) {
    await tx.run(raw('RELEASE SAVEPOINT sync_engine_rebase'));
    state.open = false;
    state.redo.length = 0;
  }
}

export async function replayWithSavepoints(
  tx: SqlTx,
  writes: readonly Replay[]
): Promise<void> {
  const redo: Array<() => Promise<unknown>> = [];
  const record: SqlTx = {
    async query(q) {
      const rows = await tx.query(q);
      if (MUTATING_SQL.test(q.sql)) redo.push(() => tx.query(q));
      return rows;
    },
    async run(q) {
      const result = await tx.run(q);
      redo.push(() => tx.run(q));
      return result;
    },
  };
  const state: SavepointState = { open: false, redo, record };
  for (const write of writes) {
    await replayOneWrite(tx, write, state);
  }
  if (state.open) await tx.run(raw('RELEASE SAVEPOINT sync_engine_rebase'));
}
