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
import { createSeededCreateId } from '@pkgs/uuid-shared-ts/seeded-create-id';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import type { FakeBlobStore } from './fake-blob-store';
import { createFakeBlobStore } from './fake-blob-store';
import type { FakeProvider, ProviderEvent } from './fake-provider';
import { createFakeProvider } from './fake-provider';
import {
  operationMutations,
  operationQueries,
  PROVIDER_SOURCE,
} from './operation-contracts';
import type { ProviderPolicy } from './operation-implementations';
import { operationImplementations } from './operation-implementations';
import type { ResultWorld } from './result-world';
import { openResultWorld, settleTurns } from './result-world';

const PROVIDER_EVENT_SOURCE = 'provider';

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
  const policy: ProviderPolicy = {
    suspended: new Set(),
    failImports: 0,
    slicesPerAttempt: null,
    crashAtSlice: null,
    overreadBytes: 0,
    sliceRuns: [],
    imported: [],
  };
  const blobStore = createFakeBlobStore();
  let acceptedCount = 0;
  const provider = createFakeProvider({
    now: time.clock.now,
    ...(options.idempotencyRetentionMs === undefined
      ? {}
      : { idempotencyRetentionMs: options.idempotencyRetentionMs }),
  });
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
  const rng = createSeededRng(23n);
  const workerIds = createSeededCreateId(rng.fork('worker').random);
  const makeWorker = (workerId: string): OperationWorker =>
    createOperationWorker({
      db: world.server.db,
      mutations: { ...mutationsByName() } as never,
      executors: implementations.executors,
      now: world.time.clock.now,
      createId: workerIds,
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
  let worker = makeWorker('worker-1');
  const runWith = async (target: OperationWorker): Promise<number> => {
    world.push.clearLog();
    const { processed } = await target.runDue();
    await world.push.deliver();
    await settleTurns();
    return processed;
  };
  const eventDeps = {
    db: world.server.db,
    now: world.time.clock.now,
    createId: workerIds,
  };
  return {
    world,
    provider,
    policy,
    blobStore,
    pruneBlobs: (retentionMs) =>
      pruneBlobs({
        db: world.server.db,
        store: blobStore,
        now: world.time.clock.now,
        ...(retentionMs === undefined ? {} : { retentionMs }),
      }),
    accepted: () => acceptedCount,
    run: () => runWith(worker),
    runAll: async (maxRounds = 20) => {
      let total = 0;
      for (let round = 0; round < maxRounds; round += 1) {
        const processed = await runWith(worker);
        total += processed;
        if (processed === 0) break;
      }
      return total;
    },
    restartWorker: (workerId) => {
      worker = makeWorker(workerId);
      return worker;
    },
    runWith,
    receive: async (event) => {
      const recorded = await recordExternalEvent(eventDeps, {
        source: PROVIDER_EVENT_SOURCE,
        eventId: event.id,
        orderKey: String(event.version),
        payload: JSON.stringify(event),
      });
      return recorded === 'too_large' ? 'duplicate' : recorded;
    },
    processEvents: async () => {
      world.push.clearLog();
      const { processed } = await processExternalEvents(
        eventDeps,
        PROVIDER_EVENT_SOURCE,
        async (event) => {
          const payload = JSON.parse(event.payload) as ProviderEvent;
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
    dispose: () => world.dispose(),
  };
}
