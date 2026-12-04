import { describe, expect, test } from 'bun:test';
import { compareNames } from '@pkgs/db-indexes-root-shared-ts/compare';
import { fingerprintSql } from '@pkgs/db-indexes-root-shared-ts/fingerprint';
import { planIndexes } from '@pkgs/db-indexes-root-shared-ts/plan';
import type {
  TableInfo,
  WorkloadManifest,
} from '@pkgs/db-indexes-root-shared-ts/types';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { genSchemaWithManifest } from './manifest';
import { fixedClock, RecordingPort } from './recording-port';
import type { GenSchema } from './schema';

const DETERMINISM_NOW = 1_700_000_000_000;

function canonicalizePlan(plan: Awaited<ReturnType<typeof planIndexes>>) {
  return JSON.stringify({
    actions: plan.actions,
    desired: [...plan.desired].map((d) => d.name).sort(compareNames),
    kept: [...plan.kept].sort(compareNames),
    skipped: [...plan.skipped].sort((a, b) => {
      const r = compareNames(a.reason, b.reason);
      if (r !== 0) return r;
      return compareNames(a.detail, b.detail);
    }),
  });
}

function tablesOf(schema: GenSchema): TableInfo[] {
  return schema.tables.map((t) => ({
    name: t.name,
    estimatedRows: Math.max(t.estimatedRows, 10_000),
  }));
}

function emptyPort(tables: readonly TableInfo[]): RecordingPort {
  return new RecordingPort({
    indexes: [],
    tables,
    usage: [],
    metas: [],
    defaultImprovement: 10,
  });
}

async function planCanonical(
  manifest: WorkloadManifest,
  tables: readonly TableInfo[]
): Promise<string> {
  const plan = await planIndexes({
    manifest,
    db: emptyPort(tables),
    clock: fixedClock(DETERMINISM_NOW),
  });
  return canonicalizePlan(plan);
}

async function sameInputsIdentical(): Promise<void> {
  await assertProperty(
    'plan determinism',
    fc.asyncProperty(genSchemaWithManifest, async ({ schema, manifest }) => {
      const tables = tablesOf(schema);
      const a = await planCanonical(manifest, tables);
      const b = await planCanonical(manifest, tables);
      expect(a).toBe(b);
    }),
    { numRuns: 15 }
  );
}

async function shuffledOrderIdentical(): Promise<void> {
  await assertProperty(
    'order independent',
    fc.asyncProperty(
      genSchemaWithManifest,
      async ({ schema, manifest: base }) => {
        if (base.queries.length < 2) return;
        const shuffled = {
          version: 1 as const,
          queries: [...base.queries].reverse(),
        };
        const tables = tablesOf(schema);
        const a = await planCanonical(base, tables);
        const b = await planCanonical(shuffled, tables);
        expect(a).toBe(b);
      }
    ),
    { numRuns: 10 }
  );
}

async function introspectNameOrderIrrelevant(): Promise<void> {
  const sql = 'SELECT id FROM notes WHERE user_id = ?';
  const manifest = {
    version: 1 as const,
    queries: [
      {
        name: 'q',
        hydrates: ['notes'],
        statements: [
          {
            index: 0,
            sql,
            fingerprint: fingerprintSql(sql),
            weight: 1,
          },
        ],
      },
    ],
  };
  const tables = [{ name: 'notes', estimatedRows: 50_000 }];
  const a = await planCanonical(manifest, tables);
  const b = await planCanonical(manifest, [...tables].reverse());
  expect(a).toBe(b);
}

describe('analyzer determinism PBT', () => {
  test('same inputs → identical plan JSON', sameInputsIdentical);
  test(
    'shuffled query order → identical after canonicalize',
    shuffledOrderIdentical
  );
  test(
    'introspect name order does not affect plan',
    introspectNameOrderIrrelevant
  );
});
