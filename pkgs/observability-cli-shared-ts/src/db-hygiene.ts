import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';

export type StatementHygieneRow = {
  readonly query_id: string;
  readonly query: string;
  readonly calls: number | string;
  readonly total_exec_ms: number | string;
  readonly mean_exec_ms: number | string;
  readonly rows: number | string;
};

type IndexKey = {
  readonly column: string;
  readonly options: number;
  readonly opclass: string;
  readonly collation: string;
};

export type IndexHygieneRow = {
  readonly table_name: string;
  readonly index_name: string;
  readonly is_primary: boolean | string;
  readonly is_unique: boolean | string;
  readonly is_valid: boolean | string;
  readonly predicate: string | null;
  readonly access_method: string;
  readonly keys: readonly IndexKey[];
  readonly included_columns: readonly string[];
};

export type IndexUsageHygieneRow = {
  readonly table_name: string;
  readonly index_name: string;
  readonly idx_scan: number | string;
  readonly index_bytes: number | string;
};

export type TableScanHygieneRow = {
  readonly table_name: string;
  readonly seq_scan: number | string;
  readonly seq_tup_read: number | string;
  readonly idx_scan: number | string | null;
  readonly n_live_tup: number | string;
};

export type DbHygieneSnapshot = {
  readonly statementsAvailable: boolean;
  readonly statementsNote?: string;
  readonly statements: readonly StatementHygieneRow[];
  readonly indexes: readonly IndexHygieneRow[];
  readonly indexUsage: readonly IndexUsageHygieneRow[];
  readonly tableScans: readonly TableScanHygieneRow[];
};

export type DbHygieneFindingKind =
  | 'pg_stat_statements_unavailable'
  | 'catalog_query_share'
  | 'dominant_slow_query'
  | 'severe_mean_latency'
  | 'invalid_index'
  | 'redundant_index'
  | 'unused_large_index'
  | 'excessive_seq_scan';

export type DbHygieneFinding = {
  readonly kind: DbHygieneFindingKind;
  readonly summary: string;
  readonly remediation: string;
};

export type DbHygieneReport = {
  readonly ok: boolean;
  readonly findings: readonly DbHygieneFinding[];
  readonly summary: {
    readonly statementCount: number;
    readonly totalExecMs: number;
    readonly catalogShare: number;
    readonly indexCount: number;
    readonly tableCount: number;
  };
};

export type DbHygieneThresholds = {
  readonly minTotalExecMsForShare: number;
  readonly minCatalogExecMs: number;
  readonly maxCatalogTimeShare: number;
  readonly minDominantCalls: number;
  readonly maxSingleQueryShare: number;
  readonly maxDominantMeanMs: number;
  readonly minSevereCalls: number;
  readonly minSevereTotalMs: number;
  readonly maxSevereMeanMs: number;
  readonly minActivityScansForUnusedCheck: number;
  readonly minUnusedIndexBytes: number;
  readonly minSeqScanLiveRows: number;
  readonly minSeqScans: number;
  readonly minSeqRowsPerScan: number;
  readonly maxSeqToIdxScanRatio: number;
};

export const DEFAULT_DB_HYGIENE_THRESHOLDS: DbHygieneThresholds = {
  minTotalExecMsForShare: 60_000,
  minCatalogExecMs: 5_000,
  maxCatalogTimeShare: 0.05,
  minDominantCalls: 50,
  maxSingleQueryShare: 0.2,
  maxDominantMeanMs: 25,
  minSevereCalls: 100,
  minSevereTotalMs: 20_000,
  maxSevereMeanMs: 200,
  minActivityScansForUnusedCheck: 1_000,
  minUnusedIndexBytes: 5 * 1024 * 1024,
  minSeqScanLiveRows: 2_000,
  minSeqScans: 200,
  minSeqRowsPerScan: 1_000,
  maxSeqToIdxScanRatio: 2,
};

const CATALOG_QUERY_RE =
  /\b(?:pg_catalog|pg_indexes|pg_class|pg_index|pg_attribute|pg_namespace|pg_constraint|information_schema)\b/i;
const HYGIENE_SELF_RE = /\b(?:pg_stat_user_indexes|pg_stat_user_tables)\b/i;
const DDL_OR_CONTROL_RE =
  /^\s*(?:CREATE|ALTER|DROP|VACUUM|ANALYZE|REINDEX|CLUSTER|TRUNCATE|COPY|BEGIN|COMMIT|ROLLBACK|SET|SHOW|RESET|DISCARD|DEALLOCATE|CHECKPOINT|GRANT|REVOKE)\b/i;
const LOCK_QUERY_RE = /\bpg_advisory_(?:xact_)?lock\b/i;

function num(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function bool(value: boolean | string): boolean {
  return value === true || value === 't' || value === 'true';
}

function compactSql(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 140);
}

function isIgnorableStatement(query: string): boolean {
  return (
    DDL_OR_CONTROL_RE.test(query) ||
    LOCK_QUERY_RE.test(query) ||
    HYGIENE_SELF_RE.test(query)
  );
}

function evaluateStatementHygiene(
  snapshot: DbHygieneSnapshot,
  thresholds: DbHygieneThresholds,
  findings: DbHygieneFinding[]
): { readonly totalExecMs: number; readonly catalogShare: number } {
  if (!snapshot.statementsAvailable) {
    findings.push({
      kind: 'pg_stat_statements_unavailable',
      summary:
        snapshot.statementsNote ?? 'pg_stat_statements could not be queried',
      remediation:
        'Ensure pg_stat_statements is enabled and obs_read inherits pg_monitor.',
    });
    return { totalExecMs: 0, catalogShare: 0 };
  }
  let totalExecMs = 0;
  let catalogExecMs = 0;
  const appRows: {
    readonly row: StatementHygieneRow;
    readonly totalMs: number;
    readonly meanMs: number;
    readonly calls: number;
  }[] = [];
  for (const row of snapshot.statements) {
    if (isIgnorableStatement(row.query)) continue;
    const totalMs = num(row.total_exec_ms);
    totalExecMs += totalMs;
    if (CATALOG_QUERY_RE.test(row.query)) {
      catalogExecMs += totalMs;
      continue;
    }
    appRows.push({
      row,
      totalMs,
      meanMs: num(row.mean_exec_ms),
      calls: num(row.calls),
    });
  }
  const catalogShare = totalExecMs > 0 ? catalogExecMs / totalExecMs : 0;
  if (
    totalExecMs >= thresholds.minTotalExecMsForShare &&
    catalogExecMs >= thresholds.minCatalogExecMs &&
    catalogShare > thresholds.maxCatalogTimeShare
  ) {
    findings.push({
      kind: 'catalog_query_share',
      summary: `Catalog introspection consumes ${(catalogShare * 100).toFixed(1)}% of DB time (${Math.round(catalogExecMs)}ms / ${Math.round(totalExecMs)}ms, limit ${(thresholds.maxCatalogTimeShare * 100).toFixed(0)}%)`,
      remediation:
        'Cache schema/KV introspection or gate reconcile on a schema fingerprint instead of querying pg_catalog per request.',
    });
  }
  checkAppStatementHotspots(appRows, totalExecMs, thresholds, findings);
  return { totalExecMs, catalogShare };
}

function checkAppStatementHotspots(
  appRows: readonly {
    readonly row: StatementHygieneRow;
    readonly totalMs: number;
    readonly meanMs: number;
    readonly calls: number;
  }[],
  totalExecMs: number,
  thresholds: DbHygieneThresholds,
  findings: DbHygieneFinding[]
): void {
  for (const item of appRows) {
    const share = totalExecMs > 0 ? item.totalMs / totalExecMs : 0;
    const isDominant =
      totalExecMs >= thresholds.minTotalExecMsForShare &&
      item.calls >= thresholds.minDominantCalls &&
      share > thresholds.maxSingleQueryShare &&
      item.meanMs > thresholds.maxDominantMeanMs;
    if (isDominant) {
      findings.push({
        kind: 'dominant_slow_query',
        summary: `Query ${item.row.query_id} consumes ${(share * 100).toFixed(1)}% of DB time (mean ${item.meanMs.toFixed(1)}ms over ${String(item.calls)} calls): ${compactSql(item.row.query)}`,
        remediation:
          'Add a covering/partial index, rewrite cross-column ORs to UNION ALL, or cache stable reads.',
      });
      continue;
    }
    const isSevere =
      item.calls >= thresholds.minSevereCalls &&
      item.totalMs >= thresholds.minSevereTotalMs &&
      item.meanMs > thresholds.maxSevereMeanMs;
    if (isSevere) {
      findings.push({
        kind: 'severe_mean_latency',
        summary: `Query ${item.row.query_id} averages ${item.meanMs.toFixed(1)}ms over ${String(item.calls)} calls (${Math.round(item.totalMs)}ms total): ${compactSql(item.row.query)}`,
        remediation:
          'Inspect EXPLAIN (ANALYZE, BUFFERS) and add an index or reduce scanned rows.',
      });
    }
  }
}

type ParsedIndex = {
  readonly table: string;
  readonly name: string;
  readonly isPrimary: boolean;
  readonly isUnique: boolean;
  readonly isValid: boolean;
  readonly predicate: string;
  readonly accessMethod: string;
  readonly keys: readonly IndexKey[];
  readonly includedColumns: readonly string[];
};

function parseIndexRow(row: IndexHygieneRow): ParsedIndex {
  return {
    table: row.table_name,
    name: row.index_name,
    isPrimary: bool(row.is_primary),
    isUnique: bool(row.is_unique),
    isValid: bool(row.is_valid),
    predicate: row.predicate ?? '',
    accessMethod: row.access_method,
    keys: row.keys,
    includedColumns: row.included_columns,
  };
}

function coversIndex(covering: ParsedIndex, index: ParsedIndex): boolean {
  return (
    covering.accessMethod === 'btree' &&
    index.accessMethod === 'btree' &&
    covering.predicate === index.predicate &&
    index.keys.length > 0 &&
    index.keys.every((key, position) => {
      const other = covering.keys[position];
      return (
        other !== undefined &&
        key.column === other.column &&
        key.options === other.options &&
        key.opclass === other.opclass &&
        key.collation === other.collation
      );
    }) &&
    index.includedColumns.every(
      (column) =>
        covering.includedColumns.includes(column) ||
        covering.keys.some((key) => key.column === column)
    )
  );
}

function describeIndexColumns(index: ParsedIndex): string {
  return [
    ...index.keys.map((key) => key.column),
    ...index.includedColumns,
  ].join(', ');
}

function redundantIndexRemediation(name: string): string {
  if (name.startsWith('autoidx_')) {
    return `Review the workload index plan for ${name} and let index reconciliation retire it after the plan no longer requires it.`;
  }
  if (name.startsWith('ix_')) {
    return `Remove ${name} from table definitions and add it to RETIRED_DECLARED_INDEX_NAMES.`;
  }
  return `Confirm that ${name} is unnecessary and retire it through the schema that manages it.`;
}

function evaluateIndexHygiene(
  rows: readonly IndexHygieneRow[],
  findings: DbHygieneFinding[]
): void {
  const parsed = rows.map(parseIndexRow);
  const byTable = new Map<string, ParsedIndex[]>();
  for (const ix of parsed) {
    if (!ix.isValid) {
      findings.push({
        kind: 'invalid_index',
        summary: `Invalid index ${ix.name} on ${ix.table} (${describeIndexColumns(ix)})`,
        remediation: `Remove invalid index ${ix.name} concurrently and let schema reconciliation rebuild it.`,
      });
      continue;
    }
    const list = byTable.get(ix.table) ?? [];
    list.push(ix);
    byTable.set(ix.table, list);
  }
  for (const [table, indexes] of byTable) {
    for (const ix of indexes) {
      if (ix.isPrimary || ix.isUnique) continue;
      const covering = indexes.find(
        (other) =>
          other.name !== ix.name &&
          coversIndex(other, ix) &&
          (!coversIndex(ix, other) ||
            other.isUnique ||
            other.isPrimary ||
            other.name < ix.name)
      );
      if (covering !== undefined) {
        findings.push({
          kind: 'redundant_index',
          summary: `Redundant index ${ix.name} on ${table} (${describeIndexColumns(ix)}) is prefix-covered by ${covering.name} (${describeIndexColumns(covering)})`,
          remediation: redundantIndexRemediation(ix.name),
        });
      }
    }
  }
}

function totalSchemaScans(snapshot: DbHygieneSnapshot): number {
  let total = 0;
  for (const row of snapshot.indexUsage) total += num(row.idx_scan);
  for (const row of snapshot.tableScans) {
    total += num(row.seq_scan) + num(row.idx_scan);
  }
  return total;
}

function evaluateUnusedIndexes(
  snapshot: DbHygieneSnapshot,
  thresholds: DbHygieneThresholds,
  findings: DbHygieneFinding[]
): void {
  if (totalSchemaScans(snapshot) < thresholds.minActivityScansForUnusedCheck) {
    return;
  }
  for (const row of snapshot.indexUsage) {
    const scans = num(row.idx_scan);
    const bytes = num(row.index_bytes);
    if (scans !== 0 || bytes < thresholds.minUnusedIndexBytes) continue;
    const mb = (bytes / (1024 * 1024)).toFixed(1);
    findings.push({
      kind: 'unused_large_index',
      summary: `Unused non-unique index ${row.index_name} on ${row.table_name} (${mb} MiB, 0 scans)`,
      remediation: `Verify whether ${row.index_name} is still required; if not, retire it to reduce write amplification and memory pressure.`,
    });
  }
}

function evaluateHotSeqScans(
  tableScans: readonly TableScanHygieneRow[],
  thresholds: DbHygieneThresholds,
  findings: DbHygieneFinding[]
): void {
  for (const row of tableScans) {
    const live = num(row.n_live_tup);
    const seq = num(row.seq_scan);
    const idx = num(row.idx_scan);
    const avgRows = seq > 0 ? num(row.seq_tup_read) / seq : 0;
    const hot =
      live >= thresholds.minSeqScanLiveRows &&
      seq >= thresholds.minSeqScans &&
      avgRows >= thresholds.minSeqRowsPerScan &&
      seq > idx * thresholds.maxSeqToIdxScanRatio;
    if (!hot) continue;
    findings.push({
      kind: 'excessive_seq_scan',
      summary: `Table ${row.table_name} has ${String(seq)} seq scans vs ${String(idx)} idx scans (avg ${Math.round(avgRows)} rows/scan across ${String(live)} live rows)`,
      remediation: `Inspect queries hitting ${row.table_name} and add a covering or partial index for the hot predicates.`,
    });
  }
}

export function evaluateDbHygiene(
  snapshot: DbHygieneSnapshot,
  thresholds: DbHygieneThresholds = DEFAULT_DB_HYGIENE_THRESHOLDS
): DbHygieneReport {
  const findings: DbHygieneFinding[] = [];
  const { totalExecMs, catalogShare } = evaluateStatementHygiene(
    snapshot,
    thresholds,
    findings
  );
  evaluateIndexHygiene(snapshot.indexes, findings);
  evaluateUnusedIndexes(snapshot, thresholds, findings);
  evaluateHotSeqScans(snapshot.tableScans, thresholds, findings);
  return {
    ok: findings.length === 0,
    findings,
    summary: {
      statementCount: snapshot.statements.length,
      totalExecMs,
      catalogShare,
      indexCount: snapshot.indexes.length,
      tableCount: snapshot.tableScans.length,
    },
  };
}

export function formatDbHygieneReport(report: DbHygieneReport): string {
  const { summary, findings } = report;
  const header = [
    '## Production Database Hygiene',
    '',
    `- Status: ${report.ok ? 'PASS' : `FAIL (${String(findings.length)} finding${findings.length === 1 ? '' : 's'})`}`,
    `- Analyzed: ${String(summary.statementCount)} statements (${Math.round(summary.totalExecMs)}ms total, ${(summary.catalogShare * 100).toFixed(2)}% catalog), ${String(summary.indexCount)} indexes, ${String(summary.tableCount)} tables`,
  ];
  if (findings.length === 0) return header.join('\n');
  const details = findings.flatMap((finding, index) => [
    '',
    `### ${String(index + 1)}. \`${finding.kind}\``,
    `- ${finding.summary}`,
    `- Remediation: ${finding.remediation}`,
  ]);
  return [...header, ...details].join('\n');
}

export type DbHygieneSql = {
  query<Row extends Record<string, unknown>>(
    statement: Sql<Row>
  ): Promise<Row[]>;
};

export type ExtensionSchemaRow = {
  readonly schema_name: string;
};

export type ExtensionSchemaDb = {
  query(statement: Sql<ExtensionSchemaRow>): Promise<ExtensionSchemaRow[]>;
};

const SIMPLE_PG_IDENT = /^[a-zA-Z_][a-zA-Z0-9_$]*$/;

export async function resolvePgStatStatementsRelation(
  db: ExtensionSchemaDb
): Promise<string> {
  try {
    const rows = await db.query(sql<ExtensionSchemaRow>`
      SELECT n.nspname AS schema_name
      FROM pg_extension e
      JOIN pg_namespace n ON n.oid = e.extnamespace
      WHERE e.extname = 'pg_stat_statements'
      LIMIT 1
    `);
    const schema = rows[0]?.schema_name;
    if (typeof schema === 'string' && SIMPLE_PG_IDENT.test(schema)) {
      return `"${schema}".pg_stat_statements`;
    }
  } catch {
    return 'pg_stat_statements';
  }
  return 'pg_stat_statements';
}

export function statementHygieneQuery(
  relation: string
): Sql<StatementHygieneRow> {
  return sql<StatementHygieneRow>`
    WITH current_db AS (
      SELECT oid FROM pg_database WHERE datname = current_database()
    )
    SELECT
      s.queryid::text AS query_id,
      s.query,
      s.calls,
      s.total_exec_time AS total_exec_ms,
      s.mean_exec_time AS mean_exec_ms,
      s.rows
    FROM ${raw(relation)} s
    JOIN current_db d ON d.oid = s.dbid
    WHERE s.query NOT LIKE '%pg_stat_statements%'
    ORDER BY s.total_exec_time DESC
    LIMIT 200
  `;
}

async function readStatementRows(db: DbHygieneSql): Promise<{
  readonly available: boolean;
  readonly note?: string;
  readonly rows: readonly StatementHygieneRow[];
}> {
  try {
    const relation = await resolvePgStatStatementsRelation(db);
    const rows = await db.query(statementHygieneQuery(relation));
    return { available: true, rows };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      available: false,
      note: `pg_stat_statements query failed: ${detail}`,
      rows: [],
    };
  }
}

function readIndexRows(db: DbHygieneSql): Promise<IndexHygieneRow[]> {
  return db.query(sql<IndexHygieneRow>`
    WITH index_cols AS (
      SELECT ix.indexrelid,
        jsonb_agg(
          jsonb_build_object(
            'column', pg_get_indexdef(ix.indexrelid, k.ord::int, true),
            'options', ix.indoption[k.ord::int - 1],
            'opclass', ix.indclass[k.ord::int - 1]::text,
            'collation', ix.indcollation[k.ord::int - 1]::text
          ) ORDER BY k.ord
        ) FILTER (WHERE k.ord <= ix.indnkeyatts) AS keys,
        jsonb_agg(
          pg_get_indexdef(ix.indexrelid, k.ord::int, true) ORDER BY k.ord
        ) FILTER (WHERE k.ord > ix.indnkeyatts) AS included_columns
      FROM pg_index ix
      CROSS JOIN LATERAL unnest(ix.indkey) WITH ORDINALITY AS k(attnum, ord)
      GROUP BY ix.indexrelid
    )
    SELECT t.relname AS table_name, i.relname AS index_name,
      ix.indisprimary AS is_primary, ix.indisunique AS is_unique,
      ix.indisvalid AS is_valid,
      pg_get_expr(ix.indpred, ix.indrelid) AS predicate,
      am.amname AS access_method,
      COALESCE(ic.keys, '[]'::jsonb) AS keys,
      COALESCE(ic.included_columns, '[]'::jsonb) AS included_columns
    FROM pg_index ix
    JOIN pg_class t ON t.oid = ix.indrelid
    JOIN pg_class i ON i.oid = ix.indexrelid
    JOIN pg_am am ON am.oid = i.relam
    JOIN pg_namespace n ON n.oid = t.relnamespace
    LEFT JOIN index_cols ic ON ic.indexrelid = ix.indexrelid
    WHERE n.nspname = current_schema() AND t.relkind IN ('r', 'p')
    ORDER BY t.relname, i.relname
  `);
}

function readIndexUsageRows(db: DbHygieneSql): Promise<IndexUsageHygieneRow[]> {
  return db.query(sql<IndexUsageHygieneRow>`
    SELECT s.relname AS table_name, s.indexrelname AS index_name,
      s.idx_scan, pg_relation_size(s.indexrelid) AS index_bytes
    FROM pg_stat_user_indexes s
    JOIN pg_index ix ON ix.indexrelid = s.indexrelid
    WHERE s.schemaname = current_schema()
      AND ix.indisprimary = false AND ix.indisunique = false AND ix.indisvalid = true
    ORDER BY pg_relation_size(s.indexrelid) DESC
    LIMIT 100
  `);
}

function readTableScanRows(db: DbHygieneSql): Promise<TableScanHygieneRow[]> {
  return db.query(sql<TableScanHygieneRow>`
    SELECT relname AS table_name, seq_scan, seq_tup_read, idx_scan, n_live_tup
    FROM pg_stat_user_tables
    WHERE schemaname = current_schema()
    ORDER BY seq_tup_read DESC
    LIMIT 100
  `);
}

export async function queryDbHygieneSnapshot(
  db: DbHygieneSql
): Promise<DbHygieneSnapshot> {
  const statements = await readStatementRows(db);
  const indexes = await readIndexRows(db);
  const indexUsage = await readIndexUsageRows(db);
  const tableScans = await readTableScanRows(db);
  return {
    statementsAvailable: statements.available,
    ...(statements.note === undefined
      ? {}
      : { statementsNote: statements.note }),
    statements: statements.rows,
    indexes,
    indexUsage,
    tableScans,
  };
}
