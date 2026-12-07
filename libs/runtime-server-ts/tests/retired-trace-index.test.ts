import { expect, test } from 'bun:test';
import { RETIRED_DECLARED_INDEX_NAMES } from '@libs/runtime-server-ts/reconcile-postgres';
import { indexFingerprintName } from '@pkgs/db-schema-root-shared-ts/index-fingerprint';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';

test('retires the unused trace index while keeping the mutation lookup index', () => {
  const retired = indexFingerprintName('sync_engine_observability_events', [
    'trace_id',
  ]);
  expect(RETIRED_DECLARED_INDEX_NAMES).toContain(retired);
  const { indexes } = syncEngineServerSchema.snapshot();
  expect(indexes).not.toContainEqual([
    'sync_engine_observability_events',
    'trace_id',
  ]);
  expect(indexes).toContainEqual([
    'sync_engine_observability_events',
    'mutation_id',
  ]);
});
