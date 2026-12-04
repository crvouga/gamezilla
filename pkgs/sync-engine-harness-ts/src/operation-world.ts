import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  processExternalEvents,
  recordExternalEvent,
} from '@pkgs/sync-engine-server-ts/external-events';
import { createExternalReads } from '@pkgs/sync-engine-server-ts/external-reads';
import type { OperationWorker } from '@pkgs/sync-engine-server-ts/operation-worker';
import { createOperationWorker } from '@pkgs/sync-engine-server-ts/operation-worker';
import { pruneBlobs } from '@pkgs/sync-engine-server-ts/prune-blobs';
import { SYNC_ENGINE_OPERATIONS } from '@pkgs/sync-engine-shared-ts/tables';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { createSeededCreateId } from '@pkgs/uuid-shared-ts/seeded-create-id';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import { z } from 'zod';
import type { FakeBlobStore } from './fake-blob-store';
import { createFakeBlobStore } from './fake-blob-store';
import type {
  FakeProvider,
  FakeProviderOptions,
  ProviderEvent,
} from './fake-provider';
import { createFakeProvider } from './fake-provider';
import {
  operationMutations,
  operationQueries,
  PROVIDER_SOURCE,
} from './operation-contracts';
import type { ProviderPolicy } from './operation-implementations';
import { operationImplementations } from './operation-implementations';
import type { ResultWorld } from './result-world';
import { openResultWorld } from './result-world';
import { settleTurns } from './world-push-fabric';

const PROVIDER_EVENT_SOURCE = 'provider';

const providerEventSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  version: z.number(),
});

export type OperationWorld = {
  readonly world: ResultWorld;
  readonly provider: FakeProvider;
  readonly policy: ProviderPolicy;
  readonly blobStore: FakeBlobStore;
  readonly pruneBlobs: (retentionMs?: number) => Promise<number>;
  readonly accepted: () => number;
  readonly run: () => Promise<number>;
  readonly runAll: (maxRounds?: number) => Promise<number>;
  readonly restartWorker: (workerId: string) => OperationWorker;
  readonly runWith: (worker: OperationWorker) => Promise<number>;
  readonly receive: (event: ProviderEvent) => Promise<'recorded' | 'duplicate'>;
  readonly processEvents: () => Promise<number>;
  readonly dispose: () => Promise<void>;
};

function mutationsByName() {
  return Object.fromEntries(operationMutations.map((m) => [m.name, m]));
}

function queriesByName() {
  return Object.fromEntries(operationQueries.map((q) => [q.name, q]));
}

function emptyPolicy(): ProviderPolicy {
  return {
    suspended: new Set(),
    failImports: 0,
    slicesPerAttempt: null,
    crashAtSlice: null,
    overreadBytes: 0,
    sliceRuns: [],
    imported: [],
  };
}

type WorldParts = {
  readonly world: ResultWorld;
  readonly createId: CreateId;
  readonly external: ReturnType<typeof createExternalReads>;
};

function workerFactory(
  parts: WorldParts,
  implementations: ReturnType<typeof operationImplementations>,
  blobStore: FakeBlobStore
): (workerId: string) => OperationWorker {
  const { world } = parts;
  return (workerId) =>
    createOperationWorker({
      db: world.server.db,
      mutations: mutationsByName(),
      executors: implementations.executors,
      now: world.time.clock.now,
      createId: parts.createId,
      timers: world.time.timers,
      workerId,
      blobs: blobStore,
      notify: ({ actorId }) =>
        world.server.notifyFanout({
          topics: [`user:${actorId}`],
          tables: [SYNC_ENGINE_OPERATIONS],
          label: 'operation',
        }),
    });
}

function providerEvents(parts: WorldParts) {
  const { world, external } = parts;
  const eventDeps = {
    db: world.server.db,
    now: world.time.clock.now,
    createId: parts.createId,
  };
  return {
    receive: async (
      event: ProviderEvent
    ): Promise<'recorded' | 'duplicate'> => {
      const recorded = await recordExternalEvent(eventDeps, {
        source: PROVIDER_EVENT_SOURCE,
        eventId: event.id,
        orderKey: String(event.version),
        payload: JSON.stringify(event),
      });
      return recorded === 'too_large' ? 'duplicate' : recorded;
    },
    processEvents: async (): Promise<number> => {
      world.push.clearLog();
      const { processed } = await processExternalEvents(
        eventDeps,
        PROVIDER_EVENT_SOURCE,
        async (event) => {
          const payload = providerEventSchema.parse(JSON.parse(event.payload));
          external.invalidate(`${PROVIDER_SOURCE}:${payload.accountId}`);
          await world.server.notifyFanout({
            topics: [`user:${payload.accountId}`],
            tables: [PROVIDER_SOURCE],
            label: 'provider-event',
          });
          return { kind: 'done' };
        }
      );
      await world.push.deliver();
      await settleTurns();
      return processed;
    },
  };
}

function providerOptions(
  now: () => number,
  idempotencyRetentionMs: number | undefined
): FakeProviderOptions {
  return idempotencyRetentionMs === undefined
    ? { now }
    : { now, idempotencyRetentionMs };
}

function pruneStored(
  world: ResultWorld,
  store: FakeBlobStore
): OperationWorld['pruneBlobs'] {
  return (retentionMs) =>
    pruneBlobs({
      db: world.server.db,
      store,
      now: world.time.clock.now,
      ...(retentionMs === undefined ? {} : { retentionMs }),
    });
}

function workerRuns(
  world: ResultWorld,
  makeWorker: (workerId: string) => OperationWorker
) {
  let worker = makeWorker('worker-1');
  const runWith = async (target: OperationWorker): Promise<number> => {
    world.push.clearLog();
    const { processed } = await target.runDue();
    await world.push.deliver();
    await settleTurns();
    return processed;
  };
  return {
    run: () => runWith(worker),
    runAll: async (maxRounds = 20): Promise<number> => {
      let total = 0;
      for (let round = 0; round < maxRounds; round += 1) {
        const processed = await runWith(worker);
        total += processed;
        if (processed === 0) break;
      }
      return total;
    },
    restartWorker: (workerId: string): OperationWorker => {
      worker = makeWorker(workerId);
      return worker;
    },
    runWith,
  };
}

export async function openOperationWorld(
  options: {
    readonly startMs?: number;
    readonly idempotencyRetentionMs?: number;
    readonly externalMaxAgeMs?: number;
  } = {}
): Promise<OperationWorld> {
  const time = createHarnessClock({
    startMs: options.startMs ?? Date.UTC(2026, 0, 1),
  });
  const policy = emptyPolicy();
  const blobStore = createFakeBlobStore();
  let acceptedCount = 0;
  const provider = createFakeProvider(
    providerOptions(time.clock.now, options.idempotencyRetentionMs)
  );
  const external = createExternalReads({
    now: time.clock.now,
    timers: time.timers,
  });
  const implementations = operationImplementations(
    provider,
    policy,
    options.externalMaxAgeMs
  );
  const world = await openResultWorld({
    time,
    extension: {
      mutations: mutationsByName(),
      queries: queriesByName(),
      runners: implementations.runners,
      executors: implementations.executors,
      composed: { external, timers: time.timers },
      blobStore,
      onOperationsAccepted: () => {
        acceptedCount += 1;
      },
    },
  });
  const createId = createSeededCreateId(
    createSeededRng(23n).fork('worker').random
  );
  const parts: WorldParts = { world, createId, external };
  const makeWorker = workerFactory(parts, implementations, blobStore);
  return {
    world,
    provider,
    policy,
    blobStore,
    pruneBlobs: pruneStored(world, blobStore),
    accepted: () => acceptedCount,
    ...workerRuns(world, makeWorker),
    ...providerEvents(parts),
    dispose: () => world.dispose(),
  };
}
