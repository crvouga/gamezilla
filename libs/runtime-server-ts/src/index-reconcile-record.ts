import { createHash } from 'node:crypto';
import {
  MIGRATE_RECONCILE_CONFIG,
  resolveConfig,
} from '@pkgs/db-indexes-root-shared-ts/config';
import type { WorkloadManifest } from '@pkgs/db-indexes-root-shared-ts/types';
import type { KvImplPostgres } from '@pkgs/kv-postgres-shared-ts/impl-postgres';
import { releaseKvKey } from './release-kv-keys';

export const INDEX_RECONCILE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function indexReconcileFingerprint(
  manifest: WorkloadManifest,
  schemaFingerprint: string
): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        version: 2,
        schemaFingerprint,
        config: resolveConfig(MIGRATE_RECONCILE_CONFIG),
        manifest,
      })
    )
    .digest('hex');
}

export type IndexReconcileStore = Pick<KvImplPostgres, 'get' | 'put'>;

export type IndexReconcileRecord = {
  readonly fingerprint: string;
  readonly at: number;
};

const RECORD_KEY = releaseKvKey('release/index-reconcile');
const FINGERPRINT_FIELD = releaseKvKey('release/index-fingerprint');
const AT_FIELD = releaseKvKey('release/index-at');

export function indexReconcileDue(options: {
  readonly recorded: IndexReconcileRecord | undefined;
  readonly fingerprint: string;
  readonly nowMs: number;
  readonly maxAgeMs?: number;
}): boolean {
  const { recorded } = options;
  if (recorded === undefined) return true;
  if (recorded.fingerprint !== options.fingerprint) return true;
  const age = options.nowMs - recorded.at;
  return age < 0 || age >= (options.maxAgeMs ?? INDEX_RECONCILE_MAX_AGE_MS);
}

export async function recordedIndexReconcile(
  store: IndexReconcileStore
): Promise<IndexReconcileRecord | undefined> {
  const stored = await store.get(RECORD_KEY);
  const fingerprint = stored?.[FINGERPRINT_FIELD];
  const at = stored?.[AT_FIELD];
  return typeof fingerprint === 'string' &&
    typeof at === 'number' &&
    Number.isFinite(at)
    ? { fingerprint, at }
    : undefined;
}

export async function recordIndexReconcile(
  store: IndexReconcileStore,
  record: IndexReconcileRecord
): Promise<void> {
  await store.put(RECORD_KEY, {
    [FINGERPRINT_FIELD]: record.fingerprint,
    [AT_FIELD]: record.at,
  });
}

export async function reconcileIndexesWhenDue(options: {
  readonly store: IndexReconcileStore;
  readonly fingerprint: string;
  readonly nowMs: number;
  readonly reconcile: () => Promise<void>;
}): Promise<'reconciled' | 'unchanged'> {
  const recorded = await recordedIndexReconcile(options.store);
  if (
    !indexReconcileDue({
      recorded,
      fingerprint: options.fingerprint,
      nowMs: options.nowMs,
    })
  )
    return 'unchanged';
  await options.reconcile();
  await recordIndexReconcile(options.store, {
    fingerprint: options.fingerprint,
    at: options.nowMs,
  });
  return 'reconciled';
}
