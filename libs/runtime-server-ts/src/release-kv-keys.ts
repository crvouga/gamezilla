import type { KvImplPostgres } from '@pkgs/kv-postgres-shared-ts/impl-postgres';

export type ReleaseKvKey = Parameters<KvImplPostgres['get']>[0];

const REGISTERED_RELEASE_KEYS: ReadonlySet<string> = new Set([
  'release/data-sequence',
  'release/sequence',
  'release/index-reconcile',
  'release/index-fingerprint',
  'release/index-at',
]);

function isRegisteredReleaseKey(raw: string): raw is ReleaseKvKey {
  return REGISTERED_RELEASE_KEYS.has(raw);
}

/** Narrows a release key name to the KV key type; an unregistered name fails loudly. */
export function releaseKvKey(raw: string): ReleaseKvKey {
  if (isRegisteredReleaseKey(raw)) return raw;
  throw new Error(`release KV key is not registered: ${raw}`);
}
