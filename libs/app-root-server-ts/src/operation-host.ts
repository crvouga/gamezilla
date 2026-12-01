import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { MutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import { createObjectStoreBlobStore } from '@pkgs/sync-engine-server-ts/object-store-blob-store';
import { operationNotifier } from '@pkgs/sync-engine-server-ts/operation-query-runner';
import { createOperationWorker } from '@pkgs/sync-engine-server-ts/operation-worker';
import type {
  MutationAuthorize,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

export const INLINE_OPERATION_BUDGET_MS = 2_000;

export type OperationHost = {
  readonly runDue: (db: SqlClient, objects: ObjectStore) => Promise<number>;
  readonly runWithinBudget: (
    db: SqlClient,
    objects: ObjectStore
  ) => Promise<void>;
};

export type OperationHostDeps = {
  readonly mutations: MutationRegistry;
  readonly executors: MutationExecutorRegistry;
  readonly now: () => number;
  readonly createId: CreateId;
  readonly timers: Timers;
  readonly authorize: MutationAuthorize;
  readonly pubsub: () => PubSub | null;
};

export function createOperationHost(deps: OperationHostDeps): OperationHost {
  const runDue = async (
    db: SqlClient,
    objects: ObjectStore
  ): Promise<number> => {
    currentObjects = objects;
    const worker = createOperationWorker({
      db,
      mutations: deps.mutations,
      executors: deps.executors,
      now: deps.now,
      createId: deps.createId,
      timers: deps.timers,
      workerId: deps.createId(),
      blobs: createObjectStoreBlobStore(objects),
      authorize: deps.authorize,
      notify: operationNotifier({
        pubsub: deps.pubsub(),
        db,
        now: deps.now,
      }),
    });
    return (await worker.runDue()).processed;
  };
  return {
    runDue,
    runWithinBudget: (db, objects) =>
      new Promise<void>((resolve) => {
        const handle = deps.timers.setTimeout(
          resolve,
          INLINE_OPERATION_BUDGET_MS
        );
        runDue(db, objects).then(
          () => {
            deps.timers.clearTimeout(handle);
            resolve();
          },
          () => {
            deps.timers.clearTimeout(handle);
            resolve();
          }
        );
      }),
  };
}

let current: OperationHost | null = null;
let currentObjects: ObjectStore | null = null;

export function getOperationObjects(): ObjectStore {
  if (currentObjects === null)
    throw new Error('operations: object storage is not available yet');
  return currentObjects;
}

export function setOperationHost(host: OperationHost | null): void {
  current = host;
}

export function getOperationHost(): OperationHost | null {
  return current;
}
