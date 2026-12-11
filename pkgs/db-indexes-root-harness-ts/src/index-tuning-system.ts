import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Config } from '@pkgs/db-indexes-root-shared-ts/config';
import { fingerprintSql } from '@pkgs/db-indexes-root-shared-ts/fingerprint';
import { isOwnedName } from '@pkgs/db-indexes-root-shared-ts/naming';
import { reconcileIndexes } from '@pkgs/db-indexes-root-shared-ts/reconcile';
import type {
  ReconcileReport,
  WorkloadManifest,
} from '@pkgs/db-indexes-root-shared-ts/types';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import { defineProperty } from '@pkgs/harness-root-shared-ts/define-property';
import { defineRuntime } from '@pkgs/harness-root-shared-ts/define-runtime';
import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import { virtualTimeRuntime } from '@pkgs/harness-root-shared-ts/virtual-time-runtime';
import { createHarnessClock } from './clock';
import { HarnessDb } from './db';
import { checkInvariantsAsync } from './invariants';

export type Lookup = 'notesByAuthor' | 'notesByOwner';

export const LOOKUPS: readonly Lookup[] = ['notesByAuthor', 'notesByOwner'];

const LOOKUP_FIELD: Readonly<Record<Lookup, string>> = {
  notesByAuthor: 'user_id',
  notesByOwner: 'owner_id',
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PER_TABLE = 6;
const TEAM_INDEX_NAME = 'ix_notes_title';

export const TUNING_CONFIG: Partial<Config> = {
  minTableRows: 1,
  createEstimatedMs: 10,
  dropEstimatedMs: 10,
  metaEstimatedMs: 1,
  deprecationWindowDays: 1,
  maxBuildsPerRun: 3,
  maxIndexesPerTable: MAX_PER_TABLE,
};

export type Tuner = {
  readonly db: HarnessDb;
  readonly clock: ReturnType<typeof createHarnessClock>;
  manifest: WorkloadManifest;
  lastReport: ReconcileReport | null;
};

export type IndexTuning = {
  readonly session: Session;
  readonly tuner: Tuner;
};

function lookupManifest(lookups: readonly Lookup[]): WorkloadManifest {
  return {
    version: 1,
    queries: lookups.map((lookup) => {
      const sql = `SELECT id FROM notes WHERE ${LOOKUP_FIELD[lookup]} = ?`;
      return {
        name: lookup,
        hydrates: ['notes'],
        statements: [
          { index: 0, sql, fingerprint: fingerprintSql(sql), weight: 1 },
        ],
      };
    }),
  };
}

function lookupOfField(field: string | undefined): Lookup {
  const lookup = LOOKUPS.find((l) => LOOKUP_FIELD[l] === field);
  if (lookup === undefined) {
    throw new Error(`tuned index on ${String(field)} serves no lookup`);
  }
  return lookup;
}

async function tunedIndexByLookup(
  s: IndexTuning
): Promise<Map<Lookup, string>> {
  const indexes = await s.tuner.db.introspectIndexes();
  const out = new Map<Lookup, string>();
  for (const ix of indexes) {
    if (!(ix.isOwned || isOwnedName(ix.name))) continue;
    out.set(lookupOfField(ix.columns[0]), ix.name);
  }
  return out;
}

export async function tunedLookups(s: IndexTuning): Promise<Lookup[]> {
  return [...(await tunedIndexByLookup(s)).keys()].sort();
}

export async function retiringLookups(s: IndexTuning): Promise<Lookup[]> {
  const byLookup = await tunedIndexByLookup(s);
  const metas = await s.tuner.db.readOwnedMeta();
  const retiring = new Set(
    metas.filter((m) => m.deprecatedAt != null).map((m) => m.name)
  );
  return [...byLookup]
    .filter(([, name]) => retiring.has(name))
    .map(([lookup]) => lookup)
    .sort();
}

export async function usesByLookup(
  s: IndexTuning
): Promise<Map<Lookup, number>> {
  const byLookup = await tunedIndexByLookup(s);
  const usage = await s.tuner.db.readIndexUsage();
  const out = new Map<Lookup, number>();
  for (const [lookup, name] of byLookup) {
    out.set(lookup, usage.find((u) => u.name === name)?.scans ?? 0);
  }
  return out;
}

export async function teamIndexKept(s: IndexTuning): Promise<boolean> {
  const indexes = await s.tuner.db.introspectIndexes();
  return indexes.some((ix) => ix.name === TEAM_INDEX_NAME);
}

export function lastTuningChanges(s: IndexTuning): number {
  return s.tuner.lastReport?.plan.actions.length ?? 0;
}

export function tunedIndexNames(s: IndexTuning): string[] {
  return s.tuner.db.getOwnedIndexNames().sort();
}

export const declare = defineAction({
  name: 'declare',
  act: (s: IndexTuning, lookups: readonly Lookup[]) => {
    s.tuner.manifest = lookupManifest(lookups);
  },
});

export const tune = defineAction({
  name: 'tune',
  act: async (s: IndexTuning) => {
    s.tuner.lastReport = await reconcileIndexes({
      leaseOwner: 'harness-reconciler',
      manifest: s.tuner.manifest,
      db: s.tuner.db,
      clock: s.tuner.clock,
      deadlineMs: 60_000,
      config: TUNING_CONFIG,
    });
  },
});

export const daysPass = defineAction({
  name: 'daysPass',
  act: (s: IndexTuning, days: number) => {
    s.tuner.clock.advance(days * DAY_MS);
  },
});

export const use = defineAction({
  name: 'use',
  act: async (s: IndexTuning, lookup: Lookup) => {
    const name = (await tunedIndexByLookup(s)).get(lookup);
    if (name === undefined) throw new Error(`${lookup} has no tuned index`);
    s.tuner.db.bumpScans(name, 1);
  },
});

export const keepOwnIndex = defineAction({
  name: 'keepOwnIndex',
  act: (s: IndexTuning) => {
    s.tuner.db.externalAddIndex({
      name: TEAM_INDEX_NAME,
      table: 'notes',
      columns: ['title'],
      include: [],
      predicate: null,
      isUnique: false,
      isPrimary: false,
      isValid: true,
      isOwned: false,
    });
  },
});

export const tuningInvariantsHold = defineProperty({
  name: 'tuning-invariants',
  check: async (s: IndexTuning) => {
    const report = s.tuner.lastReport;
    const lastCompleted =
      report?.completed.map((a) => ({
        kind: a.kind,
        name: a.name,
      })) ?? [];
    const violations = await checkInvariantsAsync(s.tuner.db, MAX_PER_TABLE, {
      lastCompleted,
    });
    for (const a of lastCompleted) {
      if (!isOwnedName(a.name)) {
        violations.push({ id: 'I1_executed', detail: `executed ${a.name}` });
      }
    }
    if (violations.length > 0) {
      throw new Error(
        `${present(violations[0], 'violations[0]').id}: ${present(violations[0], 'violations[0]').detail}`
      );
    }
  },
});

export const indexTuningSystem = defineSystem<IndexTuning>({
  name: 'db-indexes.index-tuning',
  create(session) {
    const clock = createHarnessClock(0);
    const db = new HarnessDb({
      clock,
      tables: [
        { name: 'notes', estimatedRows: 50_000 },
        { name: 'users', estimatedRows: 50_000 },
      ],
      defaultImprovement: 10,
    });
    return {
      session,
      tuner: { db, clock, manifest: lookupManifest([]), lastReport: null },
    };
  },
  runtimes: [
    defineRuntime({
      default: true,
      name: 'virtual',
      create: () => virtualTimeRuntime(),
    }),
  ],
  actions: [declare, tune, daysPass, use, keepOwnIndex],
  properties: [tuningInvariantsHold],
});
