import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { generateCandidates } from './candidates';
import { compareNames } from './compare';
import { DEFAULT_CONFIG, resolveConfig } from './config';
import type { IngestedStatement } from './ingest';
import { ingestManifest } from './ingest';
import { parseWithNodeSqlParser } from './parse-node-sql';
import type { SchemaIndex } from './schema-coverage';
import {
  anySchemaCoversPath,
  assertSnakeCaseTable,
  isPkOnlyPath,
  pathKeyColumns,
} from './schema-coverage';
import type {
  AccessPath,
  ParsedStatement,
  SqlAntiPatternReason,
  WorkloadManifest,
} from './types';

export type IndexabilityGapReason =
  | 'parse_failed'
  | 'no_from'
  | 'empty_key'
  | 'uncovered_path'
  | SqlAntiPatternReason;

export type IndexabilityGap = {
  readonly queryName: string;
  readonly statementIndex: number;
  readonly reason: IndexabilityGapReason;
  readonly detail: string;
  readonly table?: string;
};

export type AnalyzeIndexabilityArgs = {
  readonly manifest: WorkloadManifest;
  readonly schemaIndexes: readonly SchemaIndex[];
  readonly catalogTables: ReadonlySet<string>;
  readonly parseStatement?: (sql: string) => ParsedStatement;
};

export type IndexabilityReport = {
  readonly gaps: readonly IndexabilityGap[];
  readonly classified: number;
};

function compareGaps(a: IndexabilityGap, b: IndexabilityGap): number {
  const q = compareNames(a.queryName, b.queryName);
  if (q !== 0) return q;
  if (a.statementIndex !== b.statementIndex) {
    return a.statementIndex < b.statementIndex ? -1 : 1;
  }
  return compareNames(a.reason, b.reason);
}

function pathCovered(
  path: AccessPath,
  schemaIndexes: readonly SchemaIndex[],
  catalogTables: ReadonlySet<string>
): { readonly ok: boolean; readonly detail: string } {
  const key = pathKeyColumns(path);
  const hasFilter = path.equality.length > 0 || path.range.length > 0;
  if (!hasFilter) {
    if (catalogTables.has(path.table)) {
      return { ok: true, detail: 'catalog' };
    }
    return {
      ok: false,
      detail: `unfiltered access on non-catalog table ${path.table}`,
    };
  }
  if (isPkOnlyPath(path)) {
    return { ok: true, detail: 'pk_only' };
  }
  if (anySchemaCoversPath(schemaIndexes, path)) {
    return { ok: true, detail: 'schema' };
  }
  const gen = generateCandidates(
    {
      ok: true,
      tables: [path.table],
      paths: [path],
    },
    {
      queryName: '_indexability',
      statementIndex: 0,
      weight: 1,
      config: DEFAULT_CONFIG,
    }
  );
  if (gen.candidates.length > 0) {
    return { ok: true, detail: 'autoidx_candidate' };
  }
  return {
    ok: false,
    detail: `no covering index or candidate for ${path.table} key [${key.join(',')}]`,
  };
}

function gapsForPaths(
  item: IngestedStatement,
  parsed: ParsedStatement,
  schemaIndexes: readonly SchemaIndex[],
  catalogTables: ReadonlySet<string>
): IndexabilityGap[] {
  const gaps: IndexabilityGap[] = [];
  for (let p = 0; p < parsed.paths.length; p++) {
    const path = present(parsed.paths[p], 'parsed.paths[p]');
    assert.ok(path.table.length > 0, 'path.table required');
    const cover = pathCovered(path, schemaIndexes, catalogTables);
    if (cover.ok) continue;
    const hasFilter = path.equality.length > 0 || path.range.length > 0;
    const reason: IndexabilityGapReason = !hasFilter
      ? 'empty_key'
      : 'uncovered_path';
    gaps.push({
      queryName: item.queryName,
      statementIndex: item.statement.index,
      reason,
      detail: cover.detail,
      table: path.table,
    });
  }
  return gaps;
}

function classifyIngestedStatement(
  item: IngestedStatement,
  parse: (sql: string) => ParsedStatement,
  schemaIndexes: readonly SchemaIndex[],
  catalogTables: ReadonlySet<string>
): IndexabilityGap[] {
  const parsed = parse(item.normalizedSql);
  if (!parsed.ok) {
    return [
      {
        queryName: item.queryName,
        statementIndex: item.statement.index,
        reason: 'parse_failed',
        detail: parsed.reason ?? 'parse failed',
      },
    ];
  }
  if (parsed.tables.length === 0 || parsed.paths.length === 0) {
    return [
      {
        queryName: item.queryName,
        statementIndex: item.statement.index,
        reason: 'no_from',
        detail: 'no from table / access paths',
      },
    ];
  }
  const antiPatternGaps: IndexabilityGap[] = (parsed.antiPatterns ?? []).map(
    (entry) => ({
      queryName: item.queryName,
      statementIndex: item.statement.index,
      reason: entry.reason,
      detail: entry.detail,
    })
  );
  return [
    ...antiPatternGaps,
    ...gapsForPaths(item, parsed, schemaIndexes, catalogTables),
  ];
}

function assertIndexabilityInputs(args: AnalyzeIndexabilityArgs): void {
  assert.ok(args.manifest !== undefined, 'manifest required');
  assert.ok(Array.isArray(args.schemaIndexes), 'schemaIndexes array');
  assert.ok(args.catalogTables !== undefined, 'catalogTables required');
  resolveConfig();

  for (let i = 0; i < args.schemaIndexes.length; i++) {
    const ix = present(args.schemaIndexes[i], 'args.schemaIndexes[i]');
    assertSnakeCaseTable(ix.table, `schemaIndexes[${String(i)}].table`);
    assert.ok(ix.columns.length > 0, 'schema index columns non-empty');
  }
  for (const name of args.catalogTables) {
    assertSnakeCaseTable(name, 'catalogTables entry');
  }
}

function assertGapShape(gaps: readonly IndexabilityGap[]): void {
  for (let g = 0; g < gaps.length; g++) {
    const gap = present(gaps[g], 'gaps[g]');
    assert.ok(gap.queryName.length > 0, 'gap.queryName required');
    assert.ok(
      Number.isFinite(gap.statementIndex) && gap.statementIndex >= 0,
      'gap.statementIndex >= 0'
    );
  }
}

export function analyzeIndexability(
  args: AnalyzeIndexabilityArgs
): IndexabilityReport {
  assertIndexabilityInputs(args);

  const parse =
    args.parseStatement ??
    ((sql: string) => parseWithNodeSqlParser(sql, 'Sqlite'));

  const ingested = ingestManifest(args.manifest);
  const gaps: IndexabilityGap[] = [];

  for (let i = 0; i < ingested.statements.length; i++) {
    gaps.push(
      ...classifyIngestedStatement(
        present(ingested.statements[i], 'ingested.statements[i]'),
        parse,
        args.schemaIndexes,
        args.catalogTables
      )
    );
  }

  assertGapShape(gaps);
  gaps.sort(compareGaps);
  return { gaps, classified: ingested.statements.length };
}

export function assertIndexableWorkload(args: AnalyzeIndexabilityArgs): void {
  const report = analyzeIndexability(args);
  if (report.gaps.length === 0) return;
  const lines = report.gaps.map(
    (g) =>
      `UNINDEXABLE: query "${g.queryName}" stmt ${String(g.statementIndex)}: ${g.reason}: ${g.detail}`
  );
  throw new Error(lines.join('\n'));
}
