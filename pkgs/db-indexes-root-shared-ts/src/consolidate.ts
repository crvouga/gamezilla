import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { compareNames, compareSkipped } from './compare';
import type { Config } from './config';
import { assertWithinLimit, LIMITS } from './limits';
import { ownedIndexName } from './naming';
import { keyServes, predicateServes } from './schema-coverage';
import type {
  Candidate,
  Eval,
  IndexColumn,
  SkippedItem,
  TableInfo,
} from './types';

function sameKeyColumn(actual: IndexColumn, target: IndexColumn): boolean {
  return (
    actual.name === target.name &&
    actual.order === target.order &&
    (actual.collation ?? '') === (target.collation ?? '') &&
    (actual.opclass ?? '') === (target.opclass ?? '')
  );
}

function sameColumnOptions(columns: readonly IndexColumn[]): boolean {
  const first = present(columns[0], 'columns[0]');
  return columns.every((column) =>
    sameKeyColumn({ ...column, name: first.name }, first)
  );
}

function hasKeyPrefix(kept: Candidate, cand: Candidate): boolean {
  assert.ok(kept !== undefined && cand !== undefined, 'candidates required');
  if (kept.definition.table !== cand.definition.table) return false;
  if (!predicateServes(kept.definition.predicate, cand.definition.predicate)) {
    return false;
  }
  const kc = kept.definition.columns;
  const cc = cand.definition.columns;
  if (kc.length < cc.length) return false;
  const eq = cand.equalityColumns ?? 0;
  return (
    (eq === 0 || sameColumnOptions([...kc.slice(0, eq), ...cc.slice(0, eq)])) &&
    keyServes(
      kc.map((c) => c.name),
      cc.map((c) => c.name),
      eq
    ) &&
    cc.every(
      (column, i) => i < eq || sameKeyColumn(present(kc[i], 'kc[i]'), column)
    )
  );
}

export function isPrefixCovered(kept: Candidate, cand: Candidate): boolean {
  return hasKeyPrefix(kept, cand);
}

function score(cand: Candidate, evals: ReadonlyMap<string, Eval>): number {
  const ev = evals.get(cand.name);
  const improvement = ev?.improvement ?? 1;
  return improvement * cand.weight;
}

function mergeInclude(
  a: Candidate,
  b: Candidate,
  maxIncludeColumns: number
): Candidate | null {
  assert.ok(a.definition.table === b.definition.table, 'same table');
  const keys = new Set(a.definition.columns.map((column) => column.name));
  const set = new Set([...a.definition.include, ...b.definition.include]);
  const include = [...set].filter((column) => !keys.has(column)).sort();
  if (include.length > maxIncludeColumns) return null;
  const definition = { ...a.definition, include };
  return {
    ...a,
    name: ownedIndexName(definition),
    definition,
    weight: Math.max(a.weight, b.weight),
  };
}

export type ConsolidateResult = {
  readonly kept: readonly Candidate[];
  readonly skipped: readonly SkippedItem[];
};

function buildEvalMap(evals: readonly Eval[]): Map<string, Eval> {
  const evalMap = new Map<string, Eval>();
  for (let i = 0; i < evals.length; i++) {
    const e = present(evals[i], 'evals[i]');
    evalMap.set(e.candidateName, e);
  }
  return evalMap;
}

function buildRowMap(tables: readonly TableInfo[]): Map<string, number> {
  const rowMap = new Map<string, number>();
  for (let i = 0; i < tables.length; i++) {
    const t = present(tables[i], 'tables[i]');
    rowMap.set(t.name, t.estimatedRows);
  }
  return rowMap;
}

function filterCandidates(
  candidates: readonly Candidate[],
  evalMap: ReadonlyMap<string, Eval>,
  rowMap: ReadonlyMap<string, number>,
  config: Config
): { readonly filtered: Candidate[]; readonly skipped: SkippedItem[] } {
  const filtered: Candidate[] = [];
  const skipped: SkippedItem[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const c = present(candidates[i], 'candidates[i]');
    const rows = rowMap.get(c.definition.table) ?? 0;
    const ev = evalMap.get(c.name);
    if (rows < config.minTableRows) {
      skipped.push({
        reason: 'below_min_rows',
        detail: `${c.definition.table} has ${String(rows)} rows`,
        candidateName: c.name,
        queryName: c.sourceQuery,
      });
      continue;
    }
    if (
      config.requireEvalImprovement &&
      (ev === undefined || ev.improvement < config.minImprovementFactor)
    ) {
      skipped.push({
        reason: 'low_improvement',
        detail: `improvement ${String(ev?.improvement ?? 0)}`,
        candidateName: c.name,
        queryName: c.sourceQuery,
      });
      continue;
    }
    filtered.push(c);
  }
  return { filtered, skipped };
}

function tryCoverOrKeep(
  list: Candidate[],
  candidate: Candidate,
  maxIncludeColumns: number
): void {
  for (let i = 0; i < list.length; i++) {
    const kept = present(list[i], 'list[i]');
    if (!hasKeyPrefix(kept, candidate)) continue;
    const merged = mergeInclude(kept, candidate, maxIncludeColumns);
    if (merged !== null) list[i] = merged;
    return;
  }
  list.push(candidate);
}

function greedyByPrefix(
  filtered: readonly Candidate[],
  evalMap: ReadonlyMap<string, Eval>,
  maxIncludeColumns: number
): Map<string, Candidate[]> {
  const sorted = [...filtered];
  sorted.sort((a, b) => {
    const lenDiff = b.definition.columns.length - a.definition.columns.length;
    if (lenDiff !== 0) return lenDiff;
    const fullDiff =
      Number(a.definition.predicate !== null) -
      Number(b.definition.predicate !== null);
    if (fullDiff !== 0) return fullDiff;
    return score(b, evalMap) - score(a, evalMap);
  });
  const byTable = new Map<string, Candidate[]>();
  for (let i = 0; i < sorted.length; i++) {
    const c = present(sorted[i], 'sorted[i]');
    let list = byTable.get(c.definition.table);
    if (list === undefined) {
      list = [];
      byTable.set(c.definition.table, list);
    }
    tryCoverOrKeep(list, c, maxIncludeColumns);
  }
  for (const [table, list] of byTable) {
    const sources = filtered.filter((c) => c.definition.table === table);
    byTable.set(table, withoutUnnecessary(list, sources, evalMap));
  }
  return byTable;
}

function withoutUnnecessary(
  kept: readonly Candidate[],
  sources: readonly Candidate[],
  evalMap: ReadonlyMap<string, Eval>
): Candidate[] {
  const weakestFirst = [...kept].sort((a, b) => {
    const diff = score(a, evalMap) - score(b, evalMap);
    return diff !== 0 ? diff : compareNames(a.name, b.name);
  });
  let current = [...kept];
  for (const index of weakestFirst) {
    const others = current.filter((other) => other !== index);
    const replaceable = sources
      .filter((source) => hasKeyPrefix(index, source))
      .every((source) => others.some((other) => hasKeyPrefix(other, source)));
    if (replaceable) current = others;
  }
  assert.ok(
    sources.every((source) =>
      current.some((index) => hasKeyPrefix(index, source))
    ),
    'consolidation must keep every source access served'
  );
  return current;
}

function applyTableBudgets(
  byTable: Map<string, Candidate[]>,
  evalMap: ReadonlyMap<string, Eval>,
  config: Config
): { readonly kept: Candidate[]; readonly skipped: SkippedItem[] } {
  const kept: Candidate[] = [];
  const skipped: SkippedItem[] = [];
  assertWithinLimit(
    config.maxIndexesPerTable,
    LIMITS.maxCandidatesPerStatement,
    'maxIndexesPerTable'
  );
  for (const [table, list] of byTable) {
    list.sort((a, b) => score(b, evalMap) - score(a, evalMap));
    for (let i = 0; i < list.length; i++) {
      if (i < config.maxIndexesPerTable) {
        kept.push(present(list[i], 'list[i]'));
      } else {
        skipped.push({
          reason: 'over_budget',
          detail: `table ${table} exceeds maxIndexesPerTable`,
          candidateName: present(list[i], 'list[i]').name,
          queryName: present(list[i], 'list[i]').sourceQuery,
        });
      }
    }
  }
  return { kept, skipped };
}

export function consolidateCandidates(
  candidates: readonly Candidate[],
  evals: readonly Eval[],
  tables: readonly TableInfo[],
  config: Config
): ConsolidateResult {
  assert.ok(Array.isArray(candidates), 'candidates array');
  assert.ok(Array.isArray(evals), 'evals array');
  const evalMap = buildEvalMap(evals);
  const rowMap = buildRowMap(tables);
  const { filtered, skipped: filterSkipped } = filterCandidates(
    candidates,
    evalMap,
    rowMap,
    config
  );
  const byTable = greedyByPrefix(filtered, evalMap, config.maxIncludeColumns);
  const { kept, skipped: budgetSkipped } = applyTableBudgets(
    byTable,
    evalMap,
    config
  );
  kept.sort((a, b) => compareNames(a.name, b.name));
  const skipped = [...filterSkipped, ...budgetSkipped].sort(compareSkipped);
  for (let i = 0; i < kept.length; i++) {
    const c = present(kept[i], 'kept[i]');
    assert.ok(c.name.startsWith('autoidx_'), 'kept must be owned');
    assert.ok(
      c.name === ownedIndexName(c.definition),
      'kept name matches definition'
    );
  }
  return { kept, skipped };
}
