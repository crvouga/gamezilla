import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  INDEX_RECONCILE_MAX_AGE_MS,
  type IndexReconcileStore,
  indexReconcileDue,
  indexReconcileFingerprint,
  reconcileIndexesWhenDue,
} from '@libs/runtime-server-ts/index-reconcile-record';
import type { WorkloadManifest } from '@pkgs/db-indexes-root-shared-ts/types';

function memoryStore(): IndexReconcileStore {
  let record: Awaited<ReturnType<IndexReconcileStore['get']>> = null;
  return {
    get: async () => record,
    put: async (_key, value) => {
      record = value;
    },
  };
}

const NOW = 1_000_000_000_000;

test('an unrecorded workload is reconciled', () => {
  expect(
    indexReconcileDue({ recorded: undefined, fingerprint: 'a', nowMs: NOW })
  ).toBe(true);
});

test('an unchanged workload is skipped until the record is a day old', () => {
  const recorded = { fingerprint: 'a', at: NOW };
  expect(
    indexReconcileDue({ recorded, fingerprint: 'a', nowMs: NOW + 1000 })
  ).toBe(false);
  expect(
    indexReconcileDue({
      recorded,
      fingerprint: 'a',
      nowMs: NOW + INDEX_RECONCILE_MAX_AGE_MS,
    })
  ).toBe(true);
});

test('a changed workload or a record from the future is reconciled', () => {
  expect(
    indexReconcileDue({
      recorded: { fingerprint: 'a', at: NOW },
      fingerprint: 'b',
      nowMs: NOW + 1,
    })
  ).toBe(true);
  expect(
    indexReconcileDue({
      recorded: { fingerprint: 'a', at: NOW + 5 },
      fingerprint: 'a',
      nowMs: NOW,
    })
  ).toBe(true);
});

test('a failed reconcile records nothing, so the next release tries again', async () => {
  const store = memoryStore();
  await expect(
    reconcileIndexesWhenDue({
      store,
      fingerprint: 'a',
      nowMs: NOW,
      reconcile: async () => {
        throw new Error('stuck');
      },
    })
  ).rejects.toThrow('stuck');
  let calls = 0;
  const outcome = await reconcileIndexesWhenDue({
    store,
    fingerprint: 'a',
    nowMs: NOW + 1,
    reconcile: async () => {
      calls += 1;
    },
  });
  expect([outcome, calls]).toEqual(['reconciled', 1]);
});

type Release = { fingerprint: string; advance: number };

function everyHistory(length: number): readonly (readonly Release[])[] {
  const releases: Release[] = [];
  for (const fingerprint of ['a', 'b'])
    for (const advance of [0, 3_600_000, INDEX_RECONCILE_MAX_AGE_MS])
      releases.push({ fingerprint, advance });
  let histories: readonly (readonly Release[])[] = [[]];
  for (let step = 0; step < length; step += 1) {
    histories = histories.flatMap((rest) =>
      releases.map((release) => [release, ...rest])
    );
  }
  return histories;
}

test('reconciling runs at most once per workload and day in every release history', async () => {
  for (let length = 1; length <= 4; length += 1) {
    for (const history of everyHistory(length)) {
      const store = memoryStore();
      let clock = NOW;
      const runs: { fingerprint: string; at: number }[] = [];
      for (const release of history) {
        clock += release.advance;
        await reconcileIndexesWhenDue({
          store,
          fingerprint: release.fingerprint,
          nowMs: clock,
          reconcile: async () => {
            runs.push({ fingerprint: release.fingerprint, at: clock });
          },
        });
      }
      runs.forEach((run, index) => {
        const previous = runs[index - 1];
        if (previous?.fingerprint === run.fingerprint)
          expect(run.at - previous.at).toBeGreaterThanOrEqual(
            INDEX_RECONCILE_MAX_AGE_MS
          );
      });
    }
  }
});

test('a legacy record or changed declared schema forces reconciliation of the same workload', () => {
  const manifest: WorkloadManifest = { version: 1, queries: [] };
  const legacy = createHash('sha256')
    .update(JSON.stringify(manifest))
    .digest('hex');
  const fingerprint = indexReconcileFingerprint(manifest, 'schema-a');
  for (const previous of [
    legacy,
    indexReconcileFingerprint(manifest, 'schema-b'),
  ]) {
    expect(
      indexReconcileDue({
        recorded: { fingerprint: previous, at: NOW },
        fingerprint,
        nowMs: NOW,
      })
    ).toBe(true);
  }
  expect(
    indexReconcileDue({
      recorded: { fingerprint, at: NOW },
      fingerprint: indexReconcileFingerprint(manifest, 'schema-a'),
      nowMs: NOW,
    })
  ).toBe(false);
});
