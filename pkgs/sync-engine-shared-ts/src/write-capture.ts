import { present } from '@pkgs/assert-root-shared-ts/present';
import { findNondeterministicSql } from '@pkgs/sql-client-root-shared-ts/agnostic-sql';
import type { RunResult } from '@pkgs/sql-client-root-shared-ts/interface';
import {
  bumpRequestReadVersion,
  propagateRequestMeta,
} from '@pkgs/sql-client-root-shared-ts/statement-cache';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type { ClassifiedStatement, SqlTextSource } from './classify';
import {
  FRAMEWORK_READ_ONLY_TABLE_NAMES,
  FRAMEWORK_TABLE_NAMES,
} from './framework-server-ddl';
import { injectInsert, injectUpdate } from './managed-columns';
import type { MutationDb, MutationEnv } from './mutations-types';
import { MutationError } from './mutations-types';
import type { QueryRow } from './v2';

export type WriteCaptureBag = {
  readonly touch: (table: string) => void;
  readonly addIds: (table: string, rows: readonly QueryRow[]) => void;
  readonly addImages: (table: string, rows: readonly QueryRow[]) => void;
  readonly snapshot: () => WriteCaptureSnapshot;
};

export type WriteCaptureSnapshot = {
  readonly tables: readonly string[];
  readonly ids: Readonly<Record<string, readonly string[]>>;
  readonly images: Readonly<Record<string, readonly QueryRow[]>>;
};

function ensureIdSet(
  idSets: Map<string, Set<string>>,
  table: string
): Set<string> {
  let ids = idSets.get(table);
  if (ids === undefined) {
    ids = new Set();
    idSets.set(table, ids);
  }
  return ids;
}

function ensureImageMap(
  imageMaps: Map<string, Map<string, QueryRow>>,
  table: string
): Map<string, QueryRow> {
  let images = imageMaps.get(table);
  if (images === undefined) {
    images = new Map();
    imageMaps.set(table, images);
  }
  return images;
}

export function createWriteCaptureBag(): WriteCaptureBag {
  const tableSet = new Set<string>();
  const incompleteImages = new Set<string>();
  const idSets = new Map<string, Set<string>>();
  const imageMaps = new Map<string, Map<string, QueryRow>>();

  return {
    touch(table) {
      tableSet.add(table);
      incompleteImages.add(table);
      imageMaps.delete(table);
    },
    addIds(table, rows) {
      tableSet.add(table);
      incompleteImages.add(table);
      imageMaps.delete(table);
      const ids = ensureIdSet(idSets, table);
      for (const row of rows) {
        const id = row['id'];
        if (typeof id === 'string' && id.length > 0) ids.add(id);
      }
    },
    addImages(table, rows) {
      tableSet.add(table);
      const ids = ensureIdSet(idSets, table);
      const images = incompleteImages.has(table)
        ? undefined
        : ensureImageMap(imageMaps, table);
      for (const row of rows) {
        const id = row['id'];
        if (typeof id === 'string' && id.length > 0) {
          ids.add(id);
          if (images !== undefined) images.set(id, { ...row });
        }
      }
    },
    snapshot() {
      const tables = [...tableSet].sort();
      const ids: Record<string, string[]> = {};
      const images: Record<string, QueryRow[]> = {};
      for (const table of tables) {
        const idSet = idSets.get(table);
        if (idSet !== undefined && idSet.size > 0)
          ids[table] = [...idSet].sort();
        const img = imageMaps.get(table);
        if (img !== undefined && img.size > 0) {
          images[table] = [...img.keys()]
            .sort()
            .map((id) => ({ ...present(img.get(id), 'image row') }));
        }
      }
      return { tables, ids, images };
    },
  };
}

type FastMutationStatement =
  | { readonly kind: 'read' }
  | { readonly kind: 'delete'; readonly table: string }
  | {
      readonly kind: 'write';
      readonly table: string;
      readonly op: 'insert' | 'upsert';
      readonly columns: readonly string[];
    }
  | {
      readonly kind: 'write';
      readonly table: string;
      readonly op: 'update';
      readonly setCols: readonly string[];
    };

const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const SELECT_RE = /^SELECT\b/i;
const DELETE_RE =
  /^DELETE\s+FROM\s+(?:"([a-zA-Z_][a-zA-Z0-9_]*)"|([a-zA-Z_][a-zA-Z0-9_]*))(?:\s|$|;)/i;
const INSERT_RE =
  /^INSERT\s+(?:OR\s+(?:ABORT|FAIL|IGNORE|REPLACE|ROLLBACK)\s+)?INTO\s+(?:"([a-zA-Z_][a-zA-Z0-9_]*)"|([a-zA-Z_][a-zA-Z0-9_]*))\s*\(([^()]+)\)\s*VALUES\s*\(/i;
const UPDATE_RE =
  /^UPDATE\s+(?:OR\s+(?:ABORT|FAIL|IGNORE|REPLACE|ROLLBACK)\s+)?(?:"([a-zA-Z_][a-zA-Z0-9_]*)"|([a-zA-Z_][a-zA-Z0-9_]*))\s+SET\s+/i;

function nextNonCommentIndex(sqlText: string, index: number): number | null {
  const ch = sqlText[index];
  if (ch !== undefined && /\s/.test(ch)) return index + 1;
  if (ch === '-' && sqlText[index + 1] === '-') {
    const nl = sqlText.indexOf('\n', index + 2);
    return nl === -1 ? sqlText.length : nl + 1;
  }
  if (ch === '/' && sqlText[index + 1] === '*') {
    const end = sqlText.indexOf('*/', index + 2);
    return end === -1 ? null : end + 2;
  }
  return index;
}

function skipLeadingWhitespaceAndComments(sqlText: string): string | null {
  let index = 0;
  for (let steps = 0; steps < sqlText.length; steps += 1) {
    if (index >= sqlText.length) break;
    const next = nextNonCommentIndex(sqlText, index);
    if (next === null) return null;
    if (next === index) break;
    index = next;
  }
  return sqlText.slice(index);
}

type UnquotedScan = {
  readonly multiStatement: boolean;
  readonly hasComments: boolean;
  readonly unquoted: string;
};

type ScanState = {
  quote: "'" | '"' | null;
  skipNext: boolean;
  seenSemi: boolean;
  hasComments: boolean;
  multiStatement: boolean;
  start: number;
  readonly chunks: string[];
};

function stepQuoted(text: string, index: number, state: ScanState): void {
  if (text[index] !== state.quote) return;
  if (text[index + 1] === state.quote) {
    state.skipNext = true;
    return;
  }
  state.quote = null;
  state.start = index + 1;
}

function isCommentStart(text: string, index: number): boolean {
  const ch = text[index];
  const next = text[index + 1];
  return (ch === '-' && next === '-') || (ch === '/' && next === '*');
}

function stepUnquoted(text: string, index: number, state: ScanState): void {
  const ch = text[index];
  if (ch === "'" || ch === '"') {
    state.chunks.push(text.slice(state.start, index), ' ');
    state.quote = ch;
    return;
  }
  if (isCommentStart(text, index)) state.hasComments = true;
  if (state.seenSemi && ch !== undefined && !/\s/.test(ch)) {
    state.multiStatement = true;
    return;
  }
  if (ch === ';') state.seenSemi = true;
}

function scanUnquotedSql(text: string): UnquotedScan | null {
  const state: ScanState = {
    quote: null,
    skipNext: false,
    seenSemi: false,
    hasComments: false,
    multiStatement: false,
    start: 0,
    chunks: [],
  };
  for (let i = 0; i < text.length; i += 1) {
    if (state.skipNext) {
      state.skipNext = false;
      continue;
    }
    if (state.quote !== null) stepQuoted(text, i, state);
    else stepUnquoted(text, i, state);
    if (state.multiStatement) {
      return {
        multiStatement: true,
        hasComments: state.hasComments,
        unquoted: '',
      };
    }
  }
  if (state.quote !== null) return null;
  state.chunks.push(text.slice(state.start));
  return {
    multiStatement: false,
    hasComments: state.hasComments,
    unquoted: state.chunks.join(''),
  };
}

function parseInsertColumns(rawList: string): readonly string[] | null {
  const parts = rawList.split(',');
  if (parts.length === 0) return null;
  const cols: string[] = [];
  for (const part of parts) {
    const trimmed = part.trim();
    const unquoted =
      trimmed.startsWith('"') && trimmed.endsWith('"')
        ? trimmed.slice(1, -1)
        : trimmed;
    if (!IDENT_RE.test(unquoted)) return null;
    cols.push(unquoted);
  }
  return cols;
}

function matchInsert(
  stripped: string,
  unquoted: string
): FastMutationStatement | null {
  const match = INSERT_RE.exec(stripped);
  if (match === null) return null;
  const table = match[1] ?? match[2];
  const rawCols = match[3];
  if (table === undefined || rawCols === undefined) return null;
  const columns = parseInsertColumns(rawCols);
  if (columns === null) return null;
  const isUpsert =
    /\bON\s+CONFLICT\b/i.test(unquoted) ||
    /\bON\s+DUPLICATE\s+KEY\s+UPDATE\b/i.test(unquoted);
  return {
    kind: 'write',
    table,
    op: isUpsert ? 'upsert' : 'insert',
    columns,
  };
}

function matchUpdate(stripped: string): FastMutationStatement | null {
  const match = UPDATE_RE.exec(stripped);
  if (match === null) return null;
  const table = match[1] ?? match[2];
  if (table === undefined) return null;
  return { kind: 'write', table, op: 'update', setCols: [] };
}

function matchDelete(stripped: string): FastMutationStatement | null {
  const match = DELETE_RE.exec(stripped);
  if (match === null) return null;
  const table = match[1] ?? match[2];
  if (table === undefined) return null;
  return { kind: 'delete', table };
}

function fastAnalyzeMutationSql(sqlText: string): FastMutationStatement | null {
  const stripped = skipLeadingWhitespaceAndComments(sqlText);
  if (stripped === null || stripped.length === 0) return null;
  const scan = scanUnquotedSql(stripped);
  if (scan === null || scan.multiStatement || scan.hasComments) return null;
  if (SELECT_RE.test(stripped)) return { kind: 'read' };
  const ins = matchInsert(stripped, scan.unquoted);
  if (ins !== null) return ins;
  const upd = matchUpdate(stripped);
  if (upd !== null) return upd;
  return matchDelete(stripped);
}

const FRAMEWORK_TABLE_SET: ReadonlySet<string> = new Set(FRAMEWORK_TABLE_NAMES);

const READ_ONLY_TABLE_SET: ReadonlySet<string> = new Set(
  FRAMEWORK_READ_ONLY_TABLE_NAMES
);

const NON_DOMAIN_WRITE_TABLES: ReadonlySet<string> = new Set([
  ...FRAMEWORK_TABLE_NAMES,
  'outbox_events',
  'outbox_deliveries',
]);

export type WrappedMutationDb = {
  readonly tx: MutationDb;
  readonly getCapture: () => WriteCaptureSnapshot;
};

export type WrapMutationDbOptions = {
  readonly hardDeletable?: ReadonlySet<string>;
};

export type AstMutationFallback = {
  readonly classify: (query: SqlTextSource) => ClassifiedStatement;
  readonly injectManagedColumns: <T>(
    query: Sql<T>,
    env: MutationEnv,
    op: 'insert' | 'upsert' | 'update'
  ) => Sql<T>;
};

type WrapDeps = {
  readonly tx: MutationDb;
  readonly env: MutationEnv;
  readonly capture: WriteCaptureBag;
  readonly hardDeletable: ReadonlySet<string>;
  readonly loadAstFallback: () => Promise<AstMutationFallback>;
};

type WriteOp = 'insert' | 'upsert' | 'update';

type AnalyzedMutation =
  | { readonly source: 'fast'; readonly stmt: FastMutationStatement }
  | {
      readonly source: 'ast';
      readonly stmt: ClassifiedStatement;
      readonly ast: AstMutationFallback;
    };

function hasReturning(query: Sql<unknown>): boolean {
  return /\bRETURNING\b/i.test(query.sql);
}

function withReturning<T>(query: Sql<T>): Sql<T> {
  if (hasReturning(query)) return query;
  return sql<T>`${query} RETURNING *`;
}

function isFullReturning(query: Sql<unknown>): boolean {
  return !hasReturning(query) || /\bRETURNING\s+\*\s*;?\s*$/i.test(query.sql);
}

function rejectReadOnlyTableWrite(table: string): void {
  if (!READ_ONLY_TABLE_SET.has(table)) return;
  throw new MutationError(
    'READ_ONLY_TABLE',
    `${table} holds authoritative query results; a mutation cannot write it.`,
    { table }
  );
}

function rejectNondeterministicSql(query: Sql<unknown>): void {
  const kind = findNondeterministicSql(query.sql);
  if (kind === null) return;
  throw new MutationError(
    'NONDETERMINISTIC_SQL',
    `Mutation SQL may not mint time, ids or randomness (${kind}); pass the value in as a bound parameter from env.now() or createId.`,
    { kind }
  );
}

function rejectHardDelete(
  table: string,
  hardDeletable: ReadonlySet<string>
): void {
  if (FRAMEWORK_TABLE_SET.has(table) || hardDeletable.has(table)) return;
  throw new MutationError(
    'NO_HARD_DELETE',
    `Hard DELETE FROM ${table} is forbidden; set deleted_at instead.`,
    { table }
  );
}

function rejectUnclassifiableWrite(
  classified: ClassifiedStatement,
  query: Sql<unknown>
): void {
  if (classified.kind !== 'other') return;
  if (!classified.reason.startsWith('parse_error')) return;
  const head = query.sql.trimStart().slice(0, 6).toUpperCase();
  if (!head.startsWith('INSERT') && !head.startsWith('UPDATE')) return;
  throw new MutationError(
    'UNCLASSIFIABLE_SQL',
    `Mutation SQL could not be classified: ${classified.reason}`,
    { reason: classified.reason }
  );
}

function validateMutationAccess(
  stmt: FastMutationStatement | ClassifiedStatement,
  hardDeletable: ReadonlySet<string>
): void {
  if (stmt.kind === 'delete' || stmt.kind === 'write') {
    rejectReadOnlyTableWrite(stmt.table);
  }
  if (stmt.kind === 'delete') {
    rejectHardDelete(stmt.table, hardDeletable);
  }
}

async function analyzeMutationAllowed(
  deps: WrapDeps,
  query: Sql<unknown>
): Promise<AnalyzedMutation> {
  rejectNondeterministicSql(query);
  const fast = fastAnalyzeMutationSql(query.sql);
  if (fast !== null) {
    validateMutationAccess(fast, deps.hardDeletable);
    return { source: 'fast', stmt: fast };
  }
  const ast = await deps.loadAstFallback();
  const classified = ast.classify(query);
  validateMutationAccess(classified, deps.hardDeletable);
  return { source: 'ast', stmt: classified, ast };
}

type ManagedWriteRequest<T> = {
  readonly analyzed: AnalyzedMutation;
  readonly query: Sql<T>;
  readonly table: string;
  readonly op: WriteOp;
};

function rewriteManagedWrite<T>(
  request: ManagedWriteRequest<T>,
  env: MutationEnv
): Sql<T> {
  const { analyzed, query, table, op } = request;
  if (NON_DOMAIN_WRITE_TABLES.has(table)) return query;
  if (analyzed.source === 'ast') {
    return analyzed.ast.injectManagedColumns(query, env, op);
  }
  const stmt = analyzed.stmt;
  if (stmt.kind !== 'write') return query;
  if (stmt.op === 'update') return injectUpdate(query, env, stmt.setCols);
  return injectInsert(query, env, stmt.columns);
}

async function executeManagedWrite<T extends Record<string, unknown>>(
  deps: WrapDeps,
  request: ManagedWriteRequest<T>
): Promise<T[]> {
  if (
    request.table === 'client_config' ||
    request.table === 'billing_subscriptions'
  ) {
    bumpRequestReadVersion(deps.tx, 'access');
  }
  const fullReturning = isFullReturning(request.query);
  const injected = rewriteManagedWrite(request, deps.env);
  const rows = await deps.tx.query(withReturning(injected));
  if (rows.length > 0) {
    if (fullReturning) deps.capture.addImages(request.table, rows);
    else deps.capture.addIds(request.table, rows);
  }
  return rows;
}

async function queryMutation<T extends Record<string, unknown>>(
  deps: WrapDeps,
  query: Sql<T>
): Promise<T[]> {
  const analyzed = await analyzeMutationAllowed(deps, query);
  if (analyzed.stmt.kind === 'write') {
    return executeManagedWrite(deps, {
      analyzed,
      query,
      table: analyzed.stmt.table,
      op: analyzed.stmt.op,
    });
  }
  return deps.tx.query(query);
}

async function runMutation(
  deps: WrapDeps,
  query: Sql<unknown>
): Promise<RunResult> {
  const analyzed = await analyzeMutationAllowed(deps, query);
  if (analyzed.stmt.kind === 'write') {
    const rows = await executeManagedWrite(deps, {
      analyzed,
      query: sql<QueryRow>`${query}`,
      table: analyzed.stmt.table,
      op: analyzed.stmt.op,
    });
    return { changes: rows.length, lastInsertRowid: 0 };
  }
  if (analyzed.source === 'ast') {
    rejectUnclassifiableWrite(analyzed.stmt, query);
  }
  return deps.tx.run(query);
}

export function wrapMutationDbWithFallback(
  tx: MutationDb,
  env: MutationEnv,
  loadAstFallback: () => Promise<AstMutationFallback>,
  options: WrapMutationDbOptions = {}
): WrappedMutationDb {
  const capture: WriteCaptureBag = createWriteCaptureBag();
  const hardDeletable = options.hardDeletable ?? new Set<string>();
  const deps: WrapDeps = { tx, env, capture, hardDeletable, loadAstFallback };
  const wrapped: MutationDb = propagateRequestMeta(tx, {
    query: (query) => queryMutation(deps, query),
    run: (query) => runMutation(deps, query),
  });
  return {
    tx: wrapped,
    getCapture: () => capture.snapshot(),
  };
}
