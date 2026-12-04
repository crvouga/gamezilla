import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  canonicalOps,
  catalogFromInput,
  declaredFromInput,
  indexKeysOf,
  postColumns,
  postIndexSummary,
  type ResultJson,
} from '@pkgs/db-schema-root-harness-ts/conformance';
import {
  buildLean,
  runVectorGenerator,
} from '@pkgs/db-schema-root-harness-ts/lean-proofs';
import {
  FORMAL_ROOT,
  resolveToolchain,
} from '@pkgs/db-schema-root-harness-ts/toolchain';
import { parseVectorFile } from '@pkgs/db-schema-root-harness-ts/vector-file-parse';
import { POSTGRES_CAPS } from '@pkgs/db-schema-root-shared-ts/dialect-caps';
import { planServer } from '@pkgs/db-schema-root-shared-ts/plan-server';
import { simulatePlan } from '@pkgs/db-schema-root-shared-ts/simulate-plan';

const VECTORS = join(FORMAL_ROOT, 'vectors', 'server-plan.json');
const committed = readFileSync(VECTORS, 'utf8');
const file = parseVectorFile(committed);

describe('Lean reference semantics', () => {
  test('the committed vectors are exactly what the proven Lean planner emits', () => {
    const toolchain = resolveToolchain();
    const built = buildLean(toolchain, ['dbschema.vectors']);
    expect(built.output).toBe('');
    expect(JSON.parse(runVectorGenerator(toolchain))).toEqual(file);
  }, 300_000);

  test('every vector plan Lean accepts also runs to a state that satisfies the schema', () => {
    for (const vector of file.vectors) {
      for (const result of [vector.all]) {
        if ('drift' in result) continue;
        expect(result.run).toBe(true);
        expect(result.satisfied).toBe(true);
      }
    }
  });
});

function plansFor(
  selection: 'all' | 'table' | 'index',
  vector: (typeof file.vectors)[number]
) {
  const declared = declaredFromInput(vector.input);
  const catalog = catalogFromInput(vector.input);
  return {
    declared,
    catalog,
    plan: planServer(declared, catalog, { operations: selection }),
  };
}

function opKindsOf(result: ResultJson): readonly string[] {
  return 'drift' in result ? [] : result.ops.map((op) => op.op);
}

function comparable(result: ResultJson): unknown {
  return 'drift' in result ? 'drift' : result.ops;
}

function assertSimulationMatchesLean(): void {
  for (const [at, vector] of file.vectors.entries()) {
    const { plan, catalog } = plansFor('all', vector);
    const expected = vector.all;
    if ('drift' in expected || !plan.ok) continue;
    const after = simulatePlan(plan.operations, catalog, POSTGRES_CAPS);
    if (!after.ok)
      throw new Error(`vector ${String(at)}: ${after.violation.message}`);
    expect({ at, post: postColumns(after.catalog) }).toEqual({
      at,
      post: expected.post ?? [],
    });
    const indexes = postIndexSummary(after.catalog);
    expect({
      at,
      uniques: [...indexes.uniques].map((u) => u.join(',')).sort(),
    }).toEqual({
      at,
      uniques: (expected.postUniques ?? []).map((u) => u.join(',')).sort(),
    });
    expect({ at, plain: [...indexes.plain].sort() }).toEqual({
      at,
      plain: [...(expected.postIndexes ?? [])]
        .filter((entry) => entry.length > 0)
        .sort(),
    });
  }
}

describe('production planner against the Lean reference', () => {
  for (const selection of ['all', 'table', 'index'] as const) {
    test(`planServer(${selection}) yields the Lean operations or the same refusal`, () => {
      for (const [at, vector] of file.vectors.entries()) {
        const { plan } = plansFor(selection, vector);
        const actual = plan.ok
          ? canonicalOps(plan.operations, indexKeysOf(vector.input))
          : 'drift';
        expect({ at, selection, actual: actual as unknown }).toEqual({
          at,
          selection,
          actual: comparable(vector[selection]),
        });
      }
    });
  }

  test('the production simulation reaches the same catalog as Lean`s run', () => {
    assertSimulationMatchesLean();
  });

  test('the vectors exercise every production operation kind and both refusal and acceptance', () => {
    const results = file.vectors.flatMap((vector) => [
      vector.all,
      vector.table,
      vector.index,
    ]);
    const kinds = new Set(results.flatMap(opKindsOf));
    const drift = results.filter((result) => 'drift' in result).length;
    expect([...kinds].sort()).toEqual([
      'add_column',
      'backfill',
      'create_index',
      'create_table',
      'drop_default',
      'drop_invalid_index',
      'drop_not_null',
      'widen_integer',
    ]);
    expect(drift).toBeGreaterThan(20);
    expect(results.length - drift).toBeGreaterThan(100);
  });
});
