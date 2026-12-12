import { expect, spyOn, test } from 'bun:test';
import { createInMemorySqlClient } from '@pkgs/sql-client-root-shared-ts/impl-in-memory';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { checkCheckpointMonotonicPerScope } from '@pkgs/sync-engine-harness-ts/invariant-tracker';
import { formatCheckpoint } from '@pkgs/sync-engine-shared-ts/commit-checkpoint';
import { isLegacyWallClockCheckpoint } from '@pkgs/sync-engine-shared-ts/push-applied';

function scopeClient(row: {
  scope_hash: string;
  last_checkpoint: string;
}): SqlClient {
  const client = createInMemorySqlClient();
  spyOn(client, 'query').mockResolvedValue([row]);
  return client;
}

// regression: checkpoint-monotonic-production-ids
test('scope checkpoints may advance but may not regress', async () => {
  const later = formatCheckpoint(1_700_000_000_000, 2);
  const earlier = formatCheckpoint(1_700_000_000_000, 1);
  expect(isLegacyWallClockCheckpoint(later)).toBe(true);
  expect(isLegacyWallClockCheckpoint(earlier)).toBe(true);

  const advancingRow = { scope_hash: 'scope-1', last_checkpoint: earlier };
  const advancingClient = scopeClient(advancingRow);
  expect(await checkCheckpointMonotonicPerScope(advancingClient)).toBeNull();
  advancingRow.last_checkpoint = later;
  expect(await checkCheckpointMonotonicPerScope(advancingClient)).toBeNull();

  const regressingRow = { scope_hash: 'scope-1', last_checkpoint: later };
  const regressingClient = scopeClient(regressingRow);
  expect(await checkCheckpointMonotonicPerScope(regressingClient)).toBeNull();
  regressingRow.last_checkpoint = earlier;
  expect(
    await checkCheckpointMonotonicPerScope(regressingClient)
  ).toMatchObject({
    invariant: 'checkpoint-monotonic-per-scope',
    detail: expect.stringContaining('regressed'),
  });
});
