import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { isServerMutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  type MutationRegistrySource,
  resolveMutationRegistry,
} from './framework-options';
import type { TableChangeBus } from './table-change-bus';

export type CancellationEngine = {
  readonly options: {
    readonly db: SqlClient;
    readonly mutationRegistry: MutationRegistrySource;
    readonly getClientId: () => string;
    readonly now: () => number;
  };
  readonly bus: TableChangeBus;
  readonly uploadQueue: {
    readonly holdBack: (id: string) => (() => void) | null;
  };
  readonly blobs: {
    readonly release: (ids: readonly string[]) => Promise<void>;
  };
};

export type MutationCancellation = 'cancelled' | 'not_cancellable';

export type CancelUnacceptedDeps = {
  readonly db: SqlClient;
  readonly bus: TableChangeBus;
  readonly registry: MutationRegistrySource;
  readonly clientId: () => string;
  readonly now: () => number;
  readonly holdBack: (mutationId: string) => (() => void) | null;
  readonly releaseBlobs: (mutationIds: readonly string[]) => Promise<void>;
};

async function withdrawQueuedServerMutation(
  deps: CancelUnacceptedDeps,
  mutationId: string
): Promise<boolean> {
  const at = new Date(deps.now()).toISOString();
  return deps.db.transaction(async (tx) => {
    const [row] = await tx.query(sql<{ name: string }>`
      SELECT name FROM sync_engine_mutations
      WHERE id = ${mutationId} AND client_id = ${deps.clientId()}
        AND deleted_at IS NULL
    `);
    if (row === undefined) return false;
    const registry = await resolveMutationRegistry(deps.registry);
    const mutation = registry[row.name];
    if (mutation === undefined || !isServerMutation(mutation)) return false;
    await tx.run(sql`
      UPDATE sync_engine_mutations
      SET deleted_at = ${at}, updated_at = ${at}
      WHERE id = ${mutationId}
    `);
    return true;
  });
}

export async function cancelUnacceptedMutation(
  deps: CancelUnacceptedDeps,
  mutationId: string
): Promise<MutationCancellation> {
  const release = deps.holdBack(mutationId);
  if (release === null) return 'not_cancellable';
  try {
    if (!(await withdrawQueuedServerMutation(deps, mutationId)))
      return 'not_cancellable';
    await deps.releaseBlobs([mutationId]);
    deps.bus.emit(['sync_engine_mutations']);
    return 'cancelled';
  } finally {
    release();
  }
}

export function mutationCanceller(
  engine: CancellationEngine
): (mutationId: string) => Promise<MutationCancellation> {
  const deps: CancelUnacceptedDeps = {
    db: engine.options.db,
    bus: engine.bus,
    registry: engine.options.mutationRegistry,
    clientId: engine.options.getClientId,
    now: engine.options.now,
    holdBack: (id) => engine.uploadQueue.holdBack(id),
    releaseBlobs: (ids) => engine.blobs.release(ids),
  };
  return (mutationId) => cancelUnacceptedMutation(deps, mutationId);
}
