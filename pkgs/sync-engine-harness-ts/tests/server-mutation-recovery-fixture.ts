import sql from '@pkgs/sql-root-shared-ts/sql';
import type { OperationWorld } from '@pkgs/sync-engine-harness-ts/operation-world';
import type { WorldClient } from '@pkgs/sync-engine-harness-ts/result-world';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type {
  AnyServerMutation,
  MutationResult,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { createWorldTracker } from './operation-world-fixture';

export const worlds = createWorldTracker();

export async function open(
  options: Parameters<ReturnType<typeof createWorldTracker>['open']>[0] = {}
): Promise<OperationWorld> {
  return worlds.open(options);
}

export function phaseOf<D extends AnyServerMutation>(
  client: WorldClient,
  def: D
): () => OperationOutcome<MutationResult<D>> | null | undefined {
  const watch = client.engine.openOperation(def);
  watch.subscribe(() => undefined);
  return () => watch.getSnapshot();
}

export async function operationCount(world: OperationWorld): Promise<number> {
  const rows = await world.world.server.db.query(
    sql<{ n: number }>`SELECT COUNT(*) AS n FROM sync_engine_operations`
  );
  return Number(rows[0]?.n ?? 0);
}
