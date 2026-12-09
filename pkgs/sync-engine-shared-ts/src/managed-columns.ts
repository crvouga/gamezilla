import type { RawValue } from '@pkgs/sql-root-shared-ts/sql';
import { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { MutationEnv } from './mutations-types';

const MANAGED_INSERT = ['id', 'created_at', 'updated_at'] as const;
const VALUES_OPEN_RE = /\)\s*VALUES\s*\(/i;

export type ManagedInsertColumns = {
  readonly id: string;
  readonly created_at: string;
  readonly updated_at: string;
};

export function managedInsertColumns(
  createId: CreateId,
  now: () => number,
  id?: string
): ManagedInsertColumns {
  const nowIso = new Date(now()).toISOString();
  return {
    id: id ?? createId(),
    created_at: nowIso,
    updated_at: nowIso,
  };
}

export function managedUpdatedAtIso(now: () => number): string {
  return new Date(now()).toISOString();
}

function sqlWithValues<T = void>(
  text: string,
  values: readonly RawValue[]
): Sql<T> {
  const parts = text.split('?');
  if (parts.length !== values.length + 1) {
    throw new Error(
      `injectManagedColumns: placeholder count ${String(parts.length - 1)} !== values ${String(values.length)}`
    );
  }
  return new Sql<T>(parts, [...values]);
}

type ValuesTuples = {
  readonly open: number;
  readonly closes: readonly number[];
};

type TupleScanState = {
  depth: number;
  inQuote: boolean;
  skipNext: boolean;
  afterComma: boolean;
};

function parenDelta(ch: string | undefined): number {
  if (ch === '(') return 1;
  if (ch === ')') return -1;
  return 0;
}

function stepQuotedChar(
  text: string,
  index: number,
  state: TupleScanState
): void {
  if (text[index] !== "'") return;
  if (text[index + 1] === "'") {
    state.skipNext = true;
    return;
  }
  state.inQuote = false;
}

function stepInsideTuple(
  ch: string | undefined,
  index: number,
  state: TupleScanState,
  closes: number[]
): void {
  if (ch === "'") {
    state.inQuote = true;
    return;
  }
  state.depth += parenDelta(ch);
  if (state.depth === 0) {
    closes.push(index);
    state.afterComma = false;
  }
}

function stepBetweenTuples(
  ch: string | undefined,
  state: TupleScanState
): boolean {
  if (ch !== undefined && /\s/.test(ch)) return true;
  if (ch === ',' && !state.afterComma) {
    state.afterComma = true;
    return true;
  }
  if (ch === '(' && state.afterComma) {
    state.depth = 1;
    return true;
  }
  return false;
}

function stepTupleScan(
  text: string,
  index: number,
  state: TupleScanState,
  closes: number[]
): boolean {
  if (state.skipNext) {
    state.skipNext = false;
    return true;
  }
  if (state.inQuote) {
    stepQuotedChar(text, index, state);
    return true;
  }
  if (state.depth > 0) {
    stepInsideTuple(text[index], index, state, closes);
    return true;
  }
  return stepBetweenTuples(text[index], state);
}

function valuesTuples(text: string): ValuesTuples | null {
  const valuesOpen = text.search(VALUES_OPEN_RE);
  if (valuesOpen < 0) return null;
  const match = VALUES_OPEN_RE.exec(text.slice(valuesOpen));
  if (match === null) return null;
  const start = valuesOpen + match.index + match[0].length - 1;
  const closes: number[] = [];
  const state: TupleScanState = {
    depth: 0,
    inQuote: false,
    skipNext: false,
    afterComma: true,
  };
  for (let i = start; i < text.length; i++) {
    if (!stepTupleScan(text, i, state, closes)) break;
  }
  return closes.length === 0 ? null : { open: valuesOpen, closes };
}

function managedInsertValues(
  missing: readonly string[],
  env: MutationEnv
): RawValue[] {
  const nowIso = env.now().toISOString();
  return missing.map((col) => (col === 'id' ? env.createId() : nowIso));
}

export function injectInsert<T>(
  query: Sql<T>,
  env: MutationEnv,
  cols: readonly string[]
): Sql<T> {
  const missing = MANAGED_INSERT.filter((c) => !cols.includes(c));
  if (missing.length === 0) return query;

  const text = query.sql;
  const tuples = valuesTuples(text);
  if (tuples === null) return query;

  const colSuffix = `, ${missing.join(', ')}`;
  const valSuffix = `, ${missing.map(() => '?').join(', ')}`;
  const textParts: string[] = [text.slice(0, tuples.open), colSuffix];
  const nextValues: RawValue[] = [];
  let cursor = tuples.open;
  let valueCursor = 0;

  for (const close of tuples.closes) {
    const segment = text.slice(cursor, close);
    const placeholders = segment.split('?').length - 1;
    textParts.push(segment, valSuffix);
    nextValues.push(
      ...query.values.slice(valueCursor, valueCursor + placeholders),
      ...managedInsertValues(missing, env)
    );
    valueCursor += placeholders;
    cursor = close;
  }

  textParts.push(text.slice(cursor));
  nextValues.push(...query.values.slice(valueCursor));
  return sqlWithValues<T>(textParts.join(''), nextValues);
}

export function injectUpdate<T>(
  query: Sql<T>,
  env: MutationEnv,
  setCols: readonly string[]
): Sql<T> {
  const text = query.sql;
  if (setCols.includes('updated_at') || /\bupdated_at\s*=/i.test(text)) {
    return query;
  }
  const nowIso = env.now().toISOString();
  const setMatch = text.match(/\bSET\b/i);
  if (setMatch === null || setMatch.index === undefined) return query;
  const insertAt = setMatch.index + setMatch[0].length;
  const nextText = `${text.slice(0, insertAt)} updated_at = ?,${text.slice(insertAt)}`;
  return sqlWithValues<T>(nextText, [nowIso, ...query.values]);
}
