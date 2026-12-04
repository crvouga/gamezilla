import type { ProgramStep, RowValues } from './program';
import {
  renderCount,
  renderCreateTable,
  renderInsert,
  renderSelectAll,
  renderSoftDelete,
  renderUpdate,
} from './program';
import type { LogicalSchema, LogicalTable } from './schema';
import type { MatrixBackend } from './types';
import { assertWireSafeRows, assertWireSafeRunResult } from './wire-safety';

function requireTable(schema: LogicalSchema, name: string): LogicalTable {
  const table = schema.tables.find((t) => t.name === name);
  if (table === undefined) {
    throw new Error(`unknown table ${name}`);
  }
  return table;
}

export type ProgramResult = {
  readonly lastSelect: readonly Record<string, unknown>[];
  readonly lastCount: number | string | null;
};

type ProgramState = {
  lastSelect: readonly Record<string, unknown>[];
  lastCount: number | string | null;
};

type ReadStep = Extract<
  ProgramStep,
  { readonly kind: 'select' | 'prepare_select' | 'count' }
>;

type WriteStep = Exclude<ProgramStep, ReadStep>;

function isReadStep(step: ProgramStep): step is ReadStep {
  return (
    step.kind === 'select' ||
    step.kind === 'prepare_select' ||
    step.kind === 'count'
  );
}

async function createTables(
  backend: MatrixBackend,
  schema: LogicalSchema
): Promise<void> {
  for (const table of schema.tables) {
    await backend.client.run(renderCreateTable(backend.dialect, table));
  }
}

async function runReadStep(
  backend: MatrixBackend,
  table: LogicalTable,
  step: ReadStep,
  state: ProgramState
): Promise<void> {
  const label = backend.name;
  switch (step.kind) {
    case 'select': {
      const rows = await backend.client.query(renderSelectAll(table));
      assertWireSafeRows(rows, `${label}:select`);
      state.lastSelect = rows;
      return;
    }
    case 'prepare_select': {
      const stmt = backend.client.prepare(renderSelectAll(table));
      const rows = await stmt.query();
      assertWireSafeRows(rows, `${label}:prepare_select`);
      state.lastSelect = rows;
      return;
    }
    case 'count': {
      const rows = await backend.client.query(renderCount(table));
      assertWireSafeRows(rows, `${label}:count`);
      state.lastCount = rows[0]?.n ?? null;
      return;
    }
  }
}

async function runRolledBackInsert(
  backend: MatrixBackend,
  table: LogicalTable,
  row: RowValues
): Promise<void> {
  try {
    await backend.client.transaction(async (tx) => {
      await tx.run(renderInsert(table, row));
      throw new Error('rollback');
    });
  } catch (err: unknown) {
    if (!(err instanceof Error) || err.message !== 'rollback') throw err;
  }
}

async function runWriteStep(
  backend: MatrixBackend,
  table: LogicalTable,
  step: WriteStep
): Promise<void> {
  const label = backend.name;
  switch (step.kind) {
    case 'insert': {
      const result = await backend.client.run(renderInsert(table, step.row));
      assertWireSafeRunResult(result, `${label}:insert`);
      return;
    }
    case 'update': {
      if (Object.keys(step.patch).length === 0) return;
      const result = await backend.client.run(
        renderUpdate(table, step.id, step.patch)
      );
      assertWireSafeRunResult(result, `${label}:update`);
      return;
    }
    case 'soft_delete': {
      const result = await backend.client.run(
        renderSoftDelete(table, step.id, step.deletedAt)
      );
      assertWireSafeRunResult(result, `${label}:soft_delete`);
      return;
    }
    case 'tx_rollback_insert':
      await runRolledBackInsert(backend, table, step.row);
      return;
  }
}

async function runStep(
  backend: MatrixBackend,
  schema: LogicalSchema,
  step: ProgramStep,
  state: ProgramState
): Promise<void> {
  const table = requireTable(schema, step.table);
  if (isReadStep(step)) {
    await runReadStep(backend, table, step, state);
    return;
  }
  await runWriteStep(backend, table, step);
}

export async function runProgramOnBackend(
  backend: MatrixBackend,
  schema: LogicalSchema,
  steps: readonly ProgramStep[]
): Promise<ProgramResult> {
  await createTables(backend, schema);
  const state: ProgramState = { lastSelect: [], lastCount: null };
  for (const step of steps) {
    await runStep(backend, schema, step, state);
  }
  return { lastSelect: state.lastSelect, lastCount: state.lastCount };
}

export async function withBackendSample<T>(
  backend: MatrixBackend,
  schema: LogicalSchema,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } finally {
    await backend.cleanup(schema.tables.map((t) => t.name));
  }
}
