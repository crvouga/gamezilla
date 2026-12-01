import { NOTIFICATIONS_SERVER } from '@libs/notifications-server-ts/sub-server';
import { NOTIFICATIONS_SUB } from '@libs/notifications-shared-ts/sub';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { mutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type {
  OperationOutcome,
  OperationWire,
} from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { outcomeFromWire } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { operationOutcomeQuery } from '@pkgs/sync-engine-results-shared-ts/operation-query';
import { withFrameworkQueries } from '@pkgs/sync-engine-results-shared-ts/with-framework-queries';
import { withFrameworkRunners } from '@pkgs/sync-engine-server-ts/operation-query-runner';
import { createOperationWorker } from '@pkgs/sync-engine-server-ts/operation-worker';
import { processMutationsBatch } from '@pkgs/sync-engine-server-ts/process-mutations-batch';
import { runQuery } from '@pkgs/sync-engine-server-ts/run-query';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import type { ServerMutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';
import { openNotificationsDb } from './notifications-db';

export const NOW_MS = 1_800_000_000_000;

export type Submitted = {
  readonly mutationId: string;
  readonly applied: boolean;
  readonly refused: { readonly code: string; readonly message: string } | null;
};

export type SubmitOptions = {
  readonly actorId?: string;
  readonly mutationId?: string;
};

export type NotificationsEngine = {
  readonly db: SqlClient;
  readonly clock: { readonly now: () => number };
  readonly submit: (
    def: { readonly name: string },
    args: unknown,
    options?: SubmitOptions
  ) => Promise<Submitted>;
  readonly settle: () => Promise<void>;
  readonly outcomeOf: <A, R>(
    def: ServerMutation<string, A, R>,
    mutationId: string,
    actorId?: string
  ) => Promise<OperationOutcome<R>>;
  readonly advance: (ms: number) => void;
  readonly dispose: () => Promise<void>;
};

export async function openNotificationsEngine(): Promise<NotificationsEngine> {
  const db = await openNotificationsDb();
  const time = createHarnessClock({ startMs: NOW_MS });
  const ports = createHarnessAdapters({ seed: 7 });
  const executors = mutationExecutorRegistry(
    NOTIFICATIONS_SERVER.mutationExecutors ?? []
  );
  const mutations = mutationRegistry(await NOTIFICATIONS_SUB.mutations());
  const worker = createOperationWorker({
    db,
    mutations,
    executors,
    now: time.clock.now,
    createId: ports.createId,
    timers: time.timers,
    workerId: 'notifications-test-worker',
  });
  let sequence = 0;
  const identity = (actorId: string) => ({
    actorId,
    deviceId: 'device-1',
    accountId: actorId,
    isAnon: false,
  });
  const submit: NotificationsEngine['submit'] = async (def, args, options) => {
    sequence += 1;
    const mutationId = options?.mutationId ?? `op-${String(sequence)}`;
    const result = await db.transaction((tx) =>
      processMutationsBatch({
        transaction: tx,
        registry: mutations,
        executors,
        auth: identity(options?.actorId ?? 'alice'),
        mutations: [
          {
            id: mutationId,
            name: def.name,
            args: JSON.stringify(args),
            clientId: 'device-1',
            seq: sequence,
            createdAt: new Date(time.clock.now()).toISOString(),
            originTraceparent: null,
          },
        ],
        now: time.clock.now,
        createId: ports.createId,
      })
    );
    const verdict = result.verdicts[0];
    return {
      mutationId,
      applied: verdict?.status === 'applied',
      refused:
        verdict?.status === 'rejected'
          ? { code: verdict.code, message: verdict.message }
          : null,
    };
  };
  const settle = async (): Promise<void> => {
    for (let round = 0; round < 20; round += 1)
      if ((await worker.runDue()).processed === 0) return;
  };
  return {
    db,
    clock: time.clock,
    submit,
    settle,
    outcomeOf: async (def, mutationId, actorId = 'alice') => {
      const response = await runQuery(
        {
          db,
          registry: withFrameworkQueries({}),
          runners: withFrameworkRunners({}),
          auth: {
            ...identity(actorId),
            now: () => new Date(time.clock.now()),
          },
          nextCheckpoint: () => '1',
        },
        { name: operationOutcomeQuery.name, params: { mutationId } }
      );
      if (response.status !== 'ok' || !('result' in response))
        throw new Error(`no operation ${mutationId}`);
      return outcomeFromWire(
        response.result.value as OperationWire,
        def.result,
        time.clock.now()
      );
    },
    advance: (ms) => time.clock.advance(ms),
    dispose: () => db.disconnect(),
  };
}
