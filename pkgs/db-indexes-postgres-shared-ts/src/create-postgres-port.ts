import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { sortByName } from '@pkgs/db-indexes-root-shared-ts/compare';
import type { Config } from '@pkgs/db-indexes-root-shared-ts/config';
import { DEFAULT_CONFIG } from '@pkgs/db-indexes-root-shared-ts/config';
import {
  isOwnedName,
  ownedIndexName,
} from '@pkgs/db-indexes-root-shared-ts/naming';
import { parseWithNodeSqlParser } from '@pkgs/db-indexes-root-shared-ts/parse-node-sql';
import type {
  ActionResult,
  Candidate,
  DbPort,
  Eval,
  IndexInfo,
  OwnedMeta,
  ParsedStatement,
  PlanAction,
  Stmt,
  TableInfo,
  UsageInfo,
} from '@pkgs/db-indexes-root-shared-ts/types';
import { asOwnedIndexName } from '@pkgs/db-indexes-root-shared-ts/types';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { quotePgIdent } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { unsafe } from '@pkgs/sql-root-shared-ts/sql';
import {
  isConcurrentlyUnsupportedError,
  renderCreateIndexSql,
  renderDropIndexSql,
} from './render-ddl';

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
}

function commentMetaFromRecord(
  value: unknown,
  payload: string
): OwnedMeta | null {
  if (typeof value !== 'object' || value === null || !('name' in value)) {
    return null;
  }
  const name = value.name;
  if (typeof name !== 'string' || !isOwnedName(name)) return null;
  return {
    name: asOwnedIndexName(name),
    deprecatedAt: numberOrNull(Reflect.get(value, 'deprecatedAt')),
    usageAtDeprecation: numberOrNull(Reflect.get(value, 'usageAtDeprecation')),
    payload,
  };
}

function parseCommentMeta(comment: string | null): OwnedMeta | null {
  if (comment == null || comment.length === 0) return null;
  try {
    return commentMetaFromRecord(JSON.parse(comment), comment);
  } catch {
    return null;
  }
}

function readPlanTotalCost(root: unknown): number | undefined {
  if (root == null) throw new TypeError('EXPLAIN plan root is missing');
  if (typeof root !== 'object' || !('Plan' in root)) return undefined;
  const plan = root.Plan;
  if (typeof plan !== 'object' || plan === null || !('Total Cost' in plan)) {
    return undefined;
  }
  const cost = plan['Total Cost'];
  return typeof cost === 'number' ? cost : undefined;
}

function extractTotalCost(rows: readonly Record<string, unknown>[]): number {
  if (rows.length === 0) return 1;
  const plan = present(rows[0], 'rows[0]')['QUERY PLAN'];
  const json = typeof plan === 'string' ? (JSON.parse(plan) as unknown) : plan;
  if (!Array.isArray(json) || json.length === 0) return 1;
  const cost = readPlanTotalCost(json[0]);
  return cost !== undefined && cost > 0 ? cost : 1;
}

function hypopgFn(
  schema: string,
  fn: 'hypopg_create_index' | 'hypopg_reset'
): string {
  return `${quotePgIdent(schema)}.${fn}`;
}

async function findHypopgSchema(client: SqlClient): Promise<string | null> {
  const rows = await client.query(
    unsafe<{ nspname: string }>(`
      SELECT n.nspname
      FROM pg_extension e
      JOIN pg_namespace n ON n.oid = e.extnamespace
      WHERE e.extname = 'hypopg'
    `)
  );
  const first = rows[0];
  return first !== undefined && first.nspname.length > 0 ? first.nspname : null;
}

async function resolveHypopgSchema(client: SqlClient): Promise<string | null> {
  try {
    let schema = await findHypopgSchema(client);
    if (schema === null) {
      const available = await client.query(
        unsafe<{ default_version: string | null }>(
          `SELECT default_version FROM pg_available_extensions WHERE name = 'hypopg'`
        )
      );
      if (available.length === 0) return null;
      await client.run(unsafe('CREATE EXTENSION IF NOT EXISTS hypopg'));
      schema = await findHypopgSchema(client);
      if (schema === null) return null;
    }
    await client.run(unsafe(`SELECT ${hypopgFn(schema, 'hypopg_reset')}()`));
    return schema;
  } catch {
    return null;
  }
}

async function resetHypopg(
  client: SqlClient,
  hypopgSchema: string
): Promise<void> {
  try {
    await client.run(
      unsafe(`SELECT ${hypopgFn(hypopgSchema, 'hypopg_reset')}()`)
    );
  } catch (err) {
    throw new Error(`hypopg_reset failed: ${errorMessage(err)}`);
  }
}

function extractParenGroup(
  text: string,
  fromIndex: number
): { readonly content: string; readonly end: number } | null {
  const open = text.indexOf('(', fromIndex);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        return { content: text.slice(open + 1, i), end: i };
      }
    }
  }
  return null;
}

function cleanColName(raw: string): string {
  const stripped = raw.trim().replace(/"/g, '').split(' ')[0];
  return present(stripped, 'stripped column name');
}

function stripOuterParens(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith('(') || !trimmed.endsWith(')')) return trimmed;
  const grp = extractParenGroup(trimmed, 0);
  if (grp !== null && grp.end === trimmed.length - 1) {
    return grp.content.trim();
  }
  return trimmed;
}

function parseIndexDef(indexdef: string): {
  readonly columns: string[];
  readonly include: string[];
  readonly predicate: string | null;
} {
  const usingPos = indexdef.indexOf(' USING ');
  const keyStart = usingPos >= 0 ? usingPos : 0;
  const keyGroup = extractParenGroup(indexdef, keyStart);
  const columns =
    keyGroup === null
      ? []
      : keyGroup.content.split(',').map(cleanColName).filter(Boolean);
  const tail = keyGroup === null ? '' : indexdef.slice(keyGroup.end + 1);
  const incIdx = tail.search(/\bINCLUDE\s*\(/i);
  const incGroup = incIdx >= 0 ? extractParenGroup(tail, incIdx) : null;
  const include =
    incGroup === null
      ? []
      : incGroup.content.split(',').map(cleanColName).filter(Boolean);
  const afterInc = incGroup === null ? tail : tail.slice(incGroup.end + 1);
  const whereMatch = /\bWHERE\s+(.+)$/i.exec(afterInc);
  const predicate =
    whereMatch?.[1] === undefined ? null : stripOuterParens(whereMatch[1]);
  return { columns, include, predicate };
}

async function introspectIndexes(client: SqlClient): Promise<IndexInfo[]> {
  const rows = await client.query(
    unsafe<{
      indexname: string;
      tablename: string;
      indexdef: string;
      indisunique: boolean;
      indisprimary: boolean;
      indisvalid: boolean;
    }>(`
      SELECT
        i.relname AS indexname,
        t.relname AS tablename,
        pg_get_indexdef(i.oid) AS indexdef,
        ix.indisunique,
        ix.indisprimary,
        ix.indisvalid
      FROM pg_index ix
      JOIN pg_class i ON i.oid = ix.indexrelid
      JOIN pg_class t ON t.oid = ix.indrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = current_schema()
        AND t.relkind = 'r'
      ORDER BY i.relname
    `)
  );
  return sortByName(
    rows.map((r) => {
      const parsed = parseIndexDef(r.indexdef);
      return {
        name: r.indexname,
        table: r.tablename,
        columns: parsed.columns,
        include: parsed.include,
        predicate: parsed.predicate,
        isUnique: r.indisunique,
        isPrimary: r.indisprimary,
        isValid: r.indisvalid,
        isOwned: isOwnedName(r.indexname),
      };
    })
  );
}

async function introspectTables(client: SqlClient): Promise<TableInfo[]> {
  const rows = await client.query(
    unsafe<{ relname: string; n_live_tup: number }>(`
      SELECT c.relname, COALESCE(s.n_live_tup, 0)::bigint AS n_live_tup
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
      WHERE n.nspname = current_schema() AND c.relkind = 'r'
      ORDER BY c.relname
    `)
  );
  return sortByName(
    rows.map((r) => ({
      name: r.relname,
      estimatedRows: Number(r.n_live_tup),
    }))
  );
}

async function readIndexUsage(client: SqlClient): Promise<UsageInfo[]> {
  const rows = await client.query(
    unsafe<{ indexrelname: string; idx_scan: number }>(`
      SELECT indexrelname, COALESCE(idx_scan, 0)::bigint AS idx_scan
      FROM pg_stat_user_indexes
      ORDER BY indexrelname
    `)
  );
  return sortByName(
    rows.map((r) => ({
      name: r.indexrelname,
      scans: Number(r.idx_scan),
    }))
  );
}

async function readOwnedMeta(client: SqlClient): Promise<OwnedMeta[]> {
  const rows = await client.query(
    unsafe<{ indexname: string; description: string | null }>(`
      SELECT i.relname AS indexname, d.description
      FROM pg_class i
      JOIN pg_index ix ON ix.indexrelid = i.oid
      LEFT JOIN pg_description d ON d.objoid = i.oid AND d.objsubid = 0
      WHERE i.relname LIKE 'autoidx_%'
      ORDER BY i.relname
    `)
  );
  const out: OwnedMeta[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = present(rows[i], 'rows[i]');
    if (!isOwnedName(r.indexname)) continue;
    const parsed = parseCommentMeta(r.description);
    if (parsed != null) {
      out.push(parsed);
    } else {
      out.push({
        name: asOwnedIndexName(r.indexname),
        deprecatedAt: null,
        usageAtDeprecation: null,
        payload: r.description ?? '{}',
      });
    }
  }
  return sortByName(out);
}

async function writeOwnedMeta(client: SqlClient, m: OwnedMeta): Promise<void> {
  assert.ok(isOwnedName(m.name), 'writeOwnedMeta: owned');
  if (m.payload.length === 0 && m.deprecatedAt == null) {
    await client.run(unsafe(`COMMENT ON INDEX "${m.name}" IS NULL`));
    return;
  }
  const payload = JSON.stringify({
    name: m.name,
    deprecatedAt: m.deprecatedAt,
    usageAtDeprecation: m.usageAtDeprecation,
  });
  await client.run(
    unsafe(`COMMENT ON INDEX "${m.name}" IS '${payload.replace(/'/g, "''")}'`)
  );
}

function lowConfidenceEval(cand: Candidate): Eval {
  return {
    candidateName: cand.name,
    improvement: 1,
    baselineCost: 1,
    withIndexCost: 1,
    lowConfidence: true,
  };
}

function matchStatementForCandidate(
  cand: Candidate,
  stmts: readonly Stmt[]
): Stmt | undefined {
  return (
    stmts.find(
      (s) =>
        s.queryName === cand.sourceQuery &&
        s.index === cand.sourceStatementIndex
    ) ??
    stmts.find((s) => s.queryName === cand.sourceQuery) ??
    stmts.find((s) => (s.text ?? s.sql).includes(cand.definition.table)) ??
    stmts[0]
  );
}

async function evaluateOne(
  client: SqlClient,
  hypopgSchema: string,
  cand: Candidate,
  stmts: readonly Stmt[]
): Promise<Eval> {
  const matched = matchStatementForCandidate(cand, stmts);
  const explainSql =
    matched?.text ??
    matched?.sql ??
    `SELECT 1 FROM "${cand.definition.table}" WHERE false`;
  let createdHypo = false;
  try {
    const baselineRows = await client.query(
      unsafe<{ ['QUERY PLAN']: unknown }>(`EXPLAIN (FORMAT JSON) ${explainSql}`)
    );
    const hypoDdl = renderCreateIndexSql(
      cand.definition,
      cand.name,
      false
    ).replace(/'/g, "''");
    await client.run(
      unsafe(
        `SELECT ${hypopgFn(hypopgSchema, 'hypopg_create_index')}('${hypoDdl}')`
      )
    );
    createdHypo = true;
    const withRows = await client.query(
      unsafe<{ ['QUERY PLAN']: unknown }>(`EXPLAIN (FORMAT JSON) ${explainSql}`)
    );
    await client.run(
      unsafe(`SELECT ${hypopgFn(hypopgSchema, 'hypopg_reset')}()`)
    );
    createdHypo = false;
    const baselineCost = extractTotalCost(baselineRows);
    const withCost = extractTotalCost(withRows);
    const improvement = withCost > 0 ? baselineCost / withCost : baselineCost;
    return {
      candidateName: cand.name,
      improvement,
      baselineCost,
      withIndexCost: withCost,
      lowConfidence: false,
    };
  } catch {
    if (createdHypo) {
      await resetHypopg(client, hypopgSchema);
    }
    return lowConfidenceEval(cand);
  }
}

async function evaluateCandidates(
  client: SqlClient,
  ensureHypopg: () => Promise<string | null>,
  stmts: readonly Stmt[],
  cands: readonly Candidate[]
): Promise<Eval[]> {
  const hypopgSchema = await ensureHypopg();
  const out: Eval[] = [];
  if (hypopgSchema === null) {
    for (let i = 0; i < cands.length; i++) {
      out.push(lowConfidenceEval(present(cands[i], 'cands[i]')));
    }
    return out;
  }
  for (let i = 0; i < cands.length; i++) {
    out.push(
      await evaluateOne(
        client,
        hypopgSchema,
        present(cands[i], 'cands[i]'),
        stmts
      )
    );
  }
  return out;
}

async function runCreateOrDrop(
  client: SqlClient,
  action: PlanAction
): Promise<void> {
  switch (action.kind) {
    case 'create': {
      const def = present(action.definition, 'action.definition');
      const name = ownedIndexName(def);
      assert.ok(name === action.name, 'name matches definition');
      try {
        await client.run(unsafe(renderCreateIndexSql(def, name, true)));
      } catch (err) {
        if (!isConcurrentlyUnsupportedError(err)) throw err;
        await client.run(unsafe(renderCreateIndexSql(def, name, false)));
      }
      return;
    }
    case 'drop':
    case 'repair_invalid': {
      try {
        await client.run(unsafe(renderDropIndexSql(action.name, true)));
      } catch (err) {
        if (!isConcurrentlyUnsupportedError(err)) throw err;
        await client.run(unsafe(renderDropIndexSql(action.name, false)));
      }
      return;
    }
    case 'deprecate':
    case 'clear_deprecation':
      return;
  }
}

async function executeAction(
  client: SqlClient,
  clock: Clock,
  action: PlanAction,
  deadline: number
): Promise<ActionResult> {
  assert.ok(isOwnedName(action.name), 'execute: owned name only');
  assert.ok(
    !(action.kind === 'create' && action.definition == null),
    'create needs definition'
  );
  const remaining = Math.max(1, deadline - clock.now());
  const outcome = await runActionStatements(client, action, remaining);
  const resetFailures = await resetActionSettings(client);
  if (resetFailures.length === 0) return outcome;
  return {
    status: 'crashed',
    reason: `session timeout reset failed: ${resetFailures.join('; ')}`,
  };
}

async function runActionStatements(
  client: SqlClient,
  action: PlanAction,
  remaining: number
): Promise<ActionResult> {
  try {
    await client.run(unsafe(`SET lock_timeout = '2s'`));
    await client.run(unsafe(`SET statement_timeout = '${String(remaining)}'`));
    await runCreateOrDrop(client, action);
    return { status: 'ok' };
  } catch (err) {
    const msg = errorMessage(err);
    if (/lock_timeout|canceling statement|timeout/i.test(msg)) {
      return { status: 'deferred', reason: msg };
    }
    return { status: 'failed', reason: msg };
  }
}

async function resetSessionSetting(
  client: SqlClient,
  setting: 'lock_timeout' | 'statement_timeout'
): Promise<string | null> {
  try {
    await client.run(unsafe(`SET ${setting} = DEFAULT`));
    return null;
  } catch (err) {
    return errorMessage(err);
  }
}

async function resetActionSettings(client: SqlClient): Promise<string[]> {
  const lockFailure = await resetSessionSetting(client, 'lock_timeout');
  const statementFailure = await resetSessionSetting(
    client,
    'statement_timeout'
  );
  return [lockFailure, statementFailure].filter(
    (failure): failure is string => failure !== null
  );
}

export function createPostgresPort(
  client: SqlClient,
  options: {
    readonly clock: Clock;
    readonly config?: Partial<Config>;
  }
): DbPort {
  assert.ok(client !== undefined, 'sql client required');
  assert.ok(options.clock !== undefined, 'clock required');
  const clock = options.clock;
  const _config = { ...DEFAULT_CONFIG, ...options.config };
  void _config;
  let hypopgSchema: Promise<string | null> | null = null;

  function ensureHypopg(): Promise<string | null> {
    if (hypopgSchema === null) {
      hypopgSchema = resolveHypopgSchema(client);
    }
    return hypopgSchema;
  }

  return {
    parseStatement(sqlText: string): ParsedStatement {
      const pg = parseWithNodeSqlParser(sqlText, 'PostgreSQL');
      if (pg.ok) return pg;
      return parseWithNodeSqlParser(sqlText, 'Sqlite');
    },
    introspectIndexes: () => introspectIndexes(client),
    introspectTables: () => introspectTables(client),
    readIndexUsage: () => readIndexUsage(client),
    readOwnedMeta: () => readOwnedMeta(client),
    writeOwnedMeta: (m) => writeOwnedMeta(client, m),
    evaluateCandidates: (stmts, cands) =>
      evaluateCandidates(client, ensureHypopg, stmts, cands),
    execute: (action, deadline) =>
      executeAction(client, clock, action, deadline),
  };
}
