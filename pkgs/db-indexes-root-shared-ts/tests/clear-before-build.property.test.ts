import { describe, expect, test } from 'bun:test';
import { planIndexes } from '@pkgs/db-indexes-root-shared-ts/plan';
import type {
  Candidate,
  IndexInfo,
  OwnedMeta,
  PlanAction,
  WorkloadManifest,
} from '@pkgs/db-indexes-root-shared-ts/types';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { genSchemaWithManifest } from './manifest';
import { fixedClock, RECORDED_EPOCH, RecordingPort } from './recording-port';
import type { GenSchema } from './schema';

const CONFIG = { minTableRows: 1 };
const CLOCK = fixedClock(1_700_000_000_000);

function sized(schema: GenSchema) {
  return schema.tables.map((t) => ({
    name: t.name,
    estimatedRows: Math.max(t.estimatedRows, 10_000),
  }));
}

function invalidIndex(c: Candidate): IndexInfo {
  return {
    name: c.name,
    table: c.definition.table,
    columns: c.definition.columns.map((col) => col.name),
    include: [...c.definition.include],
    predicate: c.definition.predicate,
    isUnique: false,
    isPrimary: false,
    isValid: false,
    isOwned: true,
  };
}

function deprecatedMeta(c: Candidate): OwnedMeta {
  return {
    name: c.name,
    deprecatedAt: 0,
    usageAtDeprecation: 0,
    usageEpoch: RECORDED_EPOCH,
    payload: '{}',
  };
}

function firstBuild(actions: readonly PlanAction[]): number {
  const at = actions.findIndex(
    (a) => a.kind === 'create' || a.kind === 'repair_invalid'
  );
  return at === -1 ? actions.length : at;
}

async function checkClearedBeforeBuild(input: {
  readonly schema: GenSchema;
  readonly manifest: WorkloadManifest;
}): Promise<void> {
  const tables = sized(input.schema);
  const seed = { tables, usage: [], metas: [] };
  const first = await planIndexes({
    manifest: input.manifest,
    db: new RecordingPort({ ...seed, indexes: [] }),
    clock: CLOCK,
    config: CONFIG,
  });
  const { actions } = await planIndexes({
    manifest: input.manifest,
    db: new RecordingPort({
      ...seed,
      indexes: first.desired.map(invalidIndex),
      metas: first.desired.map(deprecatedMeta),
    }),
    clock: CLOCK,
    config: CONFIG,
  });
  const cleared = actions.filter((a) => a.kind === 'clear_deprecation');
  expect(cleared.map((a) => a.name).sort()).toEqual(
    first.desired.map((c) => c.name).sort()
  );
  expect(
    actions.findLastIndex((a) => a.kind === 'clear_deprecation')
  ).toBeLessThan(firstBuild(actions));
}

describe('deprecation is cleared before any build', () => {
  // regression: rebuild-keeps-stale-deprecation
  test('a desired index that is deprecated and invalid has its deprecation cleared, before it is rebuilt', async () => {
    await assertProperty(
      'clear-before-build',
      fc.asyncProperty(genSchemaWithManifest, checkClearedBeforeBuild),
      { numRuns: 12 }
    );
  });
});
