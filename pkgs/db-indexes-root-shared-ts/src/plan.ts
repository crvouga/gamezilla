import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { generateCandidates } from './candidates';
import { compareNames } from './compare';
import type { Config } from './config';
import { resolveConfig } from './config';
import { consolidateCandidates } from './consolidate';
import type { IngestedStatement } from './ingest';
import { ingestManifest } from './ingest';
import { assertWithinLimit, LIMITS } from './limits';
import { assertIsOwnedName, isOwnedName } from './naming';
import type {
  Candidate,
  DbPort,
  IndexInfo,
  IndexPlan,
  OwnedMeta,
  ParsedStatement,
  PlanAction,
  SkippedItem,
  Stmt,
  TableInfo,
  UsageInfo,
  WorkloadManifest,
  WorkloadStatement,
} from './types';
import { asOwnedIndexName } from './types';

function tableRowCount(tables: readonly TableInfo[], name: string): number {
  for (let i = 0; i < tables.length; i++) {
    if (present(tables[i], 'tables[i]').name === name)
      return present(tables[i], 'tables[i]').estimatedRows;
  }
  return 0;
}

function usageScans(usage: readonly UsageInfo[], name: string): number {
  for (let i = 0; i < usage.length; i++) {
    if (present(usage[i], 'usage[i]').name === name)
      return present(usage[i], 'usage[i]').scans;
  }
  return 0;
}

function metaFor(
  metas: readonly OwnedMeta[],
  name: string
): OwnedMeta | undefined {
  for (let i = 0; i < metas.length; i++) {
    if (present(metas[i], 'metas[i]').name === name) return metas[i];
  }
  return undefined;
}

function createPriority(cand: Candidate, tables: readonly TableInfo[]): number {
  const rows = tableRowCount(tables, cand.definition.table);
  return rows * cand.weight;
}

function actionKindRank(k: PlanAction['kind']): number {
  switch (k) {
    case 'repair_invalid':
      return 0;
    case 'create':
      return 1;
    case 'clear_deprecation':
      return 2;
    case 'deprecate':
      return 3;
    case 'drop':
      return 4;
  }
}

function sortPlanActions(actions: PlanAction[]): void {
  actions.sort((a, b) => {
    const rk = actionKindRank(a.kind) - actionKindRank(b.kind);
    if (rk !== 0) return rk;
    const pr = b.priority - a.priority;
    if (pr !== 0) return pr;
    const tn = compareNames(a.table, b.table);
    if (tn !== 0) return tn;
    return compareNames(a.name, b.name);
  });
}

function reservedIndexNames(indexes: readonly IndexInfo[]): Set<string> {
  const names = new Set<string>();
  for (let i = 0; i < indexes.length; i++) {
    const ix = present(indexes[i], 'indexes[i]');
    if (ix.isUnique || ix.isPrimary) names.add(ix.name);
  }
  return names;
}

function pushRepairActions(
  ownedActual: readonly IndexInfo[],
  actions: PlanAction[],
  config: Config
): void {
  for (let i = 0; i < ownedActual.length; i++) {
    const ix = present(ownedActual[i], 'ownedActual[i]');
    if (!ix.isValid && isOwnedName(ix.name)) {
      actions.push({
        kind: 'repair_invalid',
        name: asOwnedIndexName(ix.name),
        definition: null,
        estimatedMs: config.dropEstimatedMs,
        table: ix.table,
        priority: Number.MAX_SAFE_INTEGER,
      });
    }
  }
}

function pushCreateActions(args: {
  readonly desired: readonly Candidate[];
  readonly ownedActual: readonly IndexInfo[];
  readonly reservedNames: ReadonlySet<string>;
  readonly metas: readonly OwnedMeta[];
  readonly tables: readonly TableInfo[];
  readonly actions: PlanAction[];
  readonly kept: string[];
  readonly config: Config;
}): void {
  for (let i = 0; i < args.desired.length; i++) {
    const cand = present(args.desired[i], 'args.desired[i]');
    if (args.reservedNames.has(cand.name)) continue;
    const existing = args.ownedActual.find((ix) => ix.name === cand.name);
    if (existing !== undefined && existing.isValid) {
      const m = metaFor(args.metas, cand.name);
      if (m?.deprecatedAt != null) {
        args.actions.push({
          kind: 'clear_deprecation',
          name: cand.name,
          definition: cand.definition,
          estimatedMs: args.config.metaEstimatedMs,
          table: cand.definition.table,
          priority: createPriority(cand, args.tables),
        });
      }
      args.kept.push(cand.name);
      continue;
    }
    args.actions.push({
      kind: 'create',
      name: cand.name,
      definition: cand.definition,
      estimatedMs: args.config.createEstimatedMs,
      table: cand.definition.table,
      priority: createPriority(cand, args.tables),
    });
  }
}

function predicateCoveredBy(
  existingPred: string | null,
  targetPred: string | null
): boolean {
  return existingPred === null || existingPred === targetPred;
}

function columnsCoveredBy(
  targetCols: readonly string[],
  existingCols: readonly string[]
): boolean {
  if (targetCols.length > existingCols.length) return false;
  for (let i = 0; i < targetCols.length; i++) {
    if (targetCols[i] !== existingCols[i]) return false;
  }
  return true;
}

function includeCoveredBy(
  targetInclude: readonly string[],
  existingCols: readonly string[],
  existingInclude: readonly string[]
): boolean {
  if (targetInclude.length === 0) return true;
  const covered = new Set([...existingCols, ...existingInclude]);
  return targetInclude.every((col) => covered.has(col));
}

export function isOwnedCoveredByValidIndex(
  owned: IndexInfo,
  indexes: readonly IndexInfo[],
  desiredNames: ReadonlySet<string>
): boolean {
  return indexes.some(
    (other) =>
      other.name !== owned.name &&
      other.isValid &&
      other.table === owned.table &&
      (!other.isOwned || desiredNames.has(other.name)) &&
      predicateCoveredBy(other.predicate, owned.predicate) &&
      columnsCoveredBy(owned.columns, other.columns) &&
      includeCoveredBy(owned.include, other.columns, other.include)
  );
}

function filterSchemaCoveredCandidates(args: {
  readonly candidates: readonly Candidate[];
  readonly indexes: readonly IndexInfo[];
  readonly skipped: SkippedItem[];
}): Candidate[] {
  const nonOwned = args.indexes.filter((ix) => ix.isValid && !ix.isOwned);
  if (nonOwned.length === 0) return [...args.candidates];
  const out: Candidate[] = [];
  for (const cand of args.candidates) {
    const targetCols = cand.definition.columns.map((c) => c.name);
    const covering = nonOwned.find(
      (ix) =>
        ix.table === cand.definition.table &&
        predicateCoveredBy(ix.predicate, cand.definition.predicate) &&
        columnsCoveredBy(targetCols, ix.columns) &&
        includeCoveredBy(cand.definition.include, ix.columns, ix.include)
    );
    if (covering !== undefined) {
      args.skipped.push({
        reason: 'covered_by_schema',
        detail: `covered by ${covering.name}`,
        candidateName: cand.name,
        queryName: cand.sourceQuery,
      });
      continue;
    }
    out.push(cand);
  }
  return out;
}

function pushOwnedDropAction(
  ix: IndexInfo,
  dropEstimatedMs: number,
  actions: PlanAction[]
): void {
  assertIsOwnedName(ix.name);
  actions.push({
    kind: 'drop',
    name: asOwnedIndexName(ix.name),
    definition: null,
    estimatedMs: dropEstimatedMs,
    table: ix.table,
    priority: 0,
  });
}

function pushDeprecateDropActions(args: {
  readonly ownedActual: readonly IndexInfo[];
  readonly indexes: readonly IndexInfo[];
  readonly desiredByName: ReadonlyMap<string, Candidate>;
  readonly metas: readonly OwnedMeta[];
  readonly usage: readonly UsageInfo[];
  readonly config: Config;
  readonly now: number;
  readonly actions: PlanAction[];
}): void {
  const windowMs = args.config.deprecationWindowDays * 24 * 60 * 60 * 1000;
  const desiredNames = new Set(args.desiredByName.keys());
  for (let i = 0; i < args.ownedActual.length; i++) {
    const ix = present(args.ownedActual[i], 'args.ownedActual[i]');
    if (!isOwnedName(ix.name) || args.desiredByName.has(ix.name)) continue;
    if (isOwnedCoveredByValidIndex(ix, args.indexes, desiredNames)) {
      pushOwnedDropAction(ix, args.config.dropEstimatedMs, args.actions);
      continue;
    }
    const m = metaFor(args.metas, ix.name);
    const scans = usageScans(args.usage, ix.name);
    if (m?.deprecatedAt == null) {
      args.actions.push({
        kind: 'deprecate',
        name: asOwnedIndexName(ix.name),
        definition: null,
        estimatedMs: args.config.metaEstimatedMs,
        table: ix.table,
        priority: 0,
      });
      continue;
    }
    const elapsed = args.now - m.deprecatedAt;
    const usageUnchanged = m.usageAtDeprecation === scans;
    if (elapsed >= windowMs && usageUnchanged) {
      assert.ok(
        usageUnchanged,
        'I3: drop requires usage unchanged since deprecation'
      );
      assert.ok(
        elapsed >= windowMs,
        'I3: drop requires deprecation window elapsed'
      );
      pushOwnedDropAction(ix, args.config.dropEstimatedMs, args.actions);
    }
  }
}

function assertActionsWithinInvariants(
  actions: readonly PlanAction[],
  reservedNames: ReadonlySet<string>
): void {
  for (let i = 0; i < actions.length; i++) {
    const a = present(actions[i], 'actions[i]');
    assertIsOwnedName(a.name);
    assert.ok(
      !a.name.startsWith('ix_') && !a.name.startsWith('ux_'),
      'I1: plan must never target db-schema ix_/ux_ indexes'
    );
    assert.ok(
      !reservedNames.has(a.name),
      'I1: plan must never target unique/PK indexes'
    );
  }
}

export function diffOwnedIndexes(args: {
  readonly desired: readonly Candidate[];
  readonly indexes: readonly IndexInfo[];
  readonly metas: readonly OwnedMeta[];
  readonly usage: readonly UsageInfo[];
  readonly tables: readonly TableInfo[];
  readonly config: Config;
  readonly now: number;
}): { readonly actions: PlanAction[]; readonly kept: string[] } {
  const { desired, indexes, metas, usage, tables, config, now } = args;
  assert.ok(Number.isFinite(now), 'now must be finite');

  const desiredByName = new Map<string, Candidate>();
  for (let i = 0; i < desired.length; i++) {
    desiredByName.set(
      present(desired[i], 'desired[i]').name,
      present(desired[i], 'desired[i]')
    );
  }

  const actions: PlanAction[] = [];
  const kept: string[] = [];
  const reservedNames = reservedIndexNames(indexes);
  const ownedActual = indexes.filter(
    (ix) => (ix.isOwned || isOwnedName(ix.name)) && !reservedNames.has(ix.name)
  );

  pushRepairActions(ownedActual, actions, config);
  pushCreateActions({
    desired,
    ownedActual,
    reservedNames,
    metas,
    tables,
    actions,
    kept,
    config,
  });
  pushDeprecateDropActions({
    ownedActual,
    indexes,
    desiredByName,
    metas,
    usage,
    config,
    now,
    actions,
  });

  assertWithinLimit(actions.length, LIMITS.maxPlanActions, 'plan actions');
  sortPlanActions(actions);
  assertActionsWithinInvariants(actions, reservedNames);
  return { actions, kept };
}

function missingTableSkips(
  parsed: ParsedStatement,
  item: IngestedStatement,
  tableSet: ReadonlySet<string>
): SkippedItem[] {
  if (!parsed.ok) return [];
  return parsed.tables
    .filter((table) => !tableSet.has(table))
    .map(
      (table): SkippedItem => ({
        reason: 'missing_table',
        detail: `table ${table} not found`,
        queryName: item.queryName,
        statementIndex: item.statement.index,
      })
    );
}

function toStmt(statement: WorkloadStatement, queryName: string): Stmt {
  return {
    sql: statement.sql,
    fingerprint: statement.fingerprint,
    queryName,
    index: statement.index,
    ...(statement.text !== undefined ? { text: statement.text } : {}),
  };
}

function ingestStatements(args: {
  readonly statements: readonly IngestedStatement[];
  readonly db: DbPort;
  readonly tableSet: ReadonlySet<string>;
  readonly config: Config;
  readonly skipped: SkippedItem[];
}): { readonly candidates: Candidate[]; readonly stmts: Stmt[] } {
  const candidates: Candidate[] = [];
  const stmts: Stmt[] = [];
  for (const item of args.statements) {
    const parsed = args.db.parseStatement(item.normalizedSql);
    args.skipped.push(...missingTableSkips(parsed, item, args.tableSet));
    const knownParsed: ParsedStatement = parsed.ok
      ? {
          ...parsed,
          tables: parsed.tables.filter((table) => args.tableSet.has(table)),
          paths: parsed.paths.filter((path) => args.tableSet.has(path.table)),
        }
      : parsed;
    const gen = generateCandidates(knownParsed, {
      queryName: item.queryName,
      statementIndex: item.statement.index,
      weight: item.statement.weight,
      config: args.config,
    });
    args.skipped.push(...gen.skipped);
    candidates.push(...gen.candidates);
    stmts.push(toStmt(item.statement, item.queryName));
  }
  return { candidates, stmts };
}

export async function planIndexes(args: {
  readonly manifest: WorkloadManifest;
  readonly db: DbPort;
  readonly clock: Clock;
  readonly config?: Partial<Config>;
}): Promise<IndexPlan> {
  assert.ok(args.manifest !== undefined, 'manifest required');
  assert.ok(args.db !== undefined, 'db port required');
  assert.ok(args.clock !== undefined, 'clock required');
  const config = resolveConfig(args.config);
  const now = args.clock.now();
  assert.ok(Number.isFinite(now), 'clock.now must be finite');

  const ingested = ingestManifest(args.manifest);
  const skipped: SkippedItem[] = [...ingested.skipped];

  const tables = await args.db.introspectTables();
  const indexes = await args.db.introspectIndexes();
  const tableSet = new Set(tables.map((t) => t.name));
  const { candidates: allCandidates, stmts } = ingestStatements({
    statements: ingested.statements,
    db: args.db,
    tableSet,
    config,
    skipped,
  });

  allCandidates.sort((a, b) => compareNames(a.name, b.name));
  const uncovered = filterSchemaCoveredCandidates({
    candidates: allCandidates,
    indexes,
    skipped,
  });

  const evals = await args.db.evaluateCandidates(stmts, uncovered);
  const consolidated = consolidateCandidates(uncovered, evals, tables, config);
  skipped.push(...consolidated.skipped);

  const metas = await args.db.readOwnedMeta();
  const usage = await args.db.readIndexUsage();

  const { actions, kept } = diffOwnedIndexes({
    desired: consolidated.kept,
    indexes,
    metas,
    usage,
    tables,
    config,
    now,
  });

  return {
    desired: consolidated.kept,
    actions,
    skipped,
    kept: kept.map((n) => asOwnedIndexName(n)),
  };
}
