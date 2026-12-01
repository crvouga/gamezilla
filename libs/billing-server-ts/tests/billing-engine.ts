import type { BillingServices } from '@libs/billing-server-ts/billing-execution';
import { billingExecutors } from '@libs/billing-server-ts/billing-executors';
import { BILLING_OPERATIONS } from '@libs/billing-shared-ts/billing-operations';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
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
import type {
  Mutation,
  ServerMutation,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';
import { openBillingDb } from './billing-db';

export const NOW_MS = 1_800_000_000_000;

export type Submitted = {
  readonly mutationId: string;
  readonly refused: { readonly code: string; readonly message: string } | null;
};

export type BillingEngine = {
  readonly db: SqlClient;
  readonly notified: string[];
  readonly submit: <A, R>(
    def: ServerMutation<string, A, R>,
    args: unknown
  ) => Promise<Submitted>;
  readonly settle: () => Promise<void>;
  readonly outcomeOf: <A, R>(
    def: ServerMutation<string, A, R>,
    mutationId: string
  ) => Promise<OperationOutcome<R>>;
  readonly run: <A, R>(
    def: ServerMutation<string, A, R>,
    args: unknown
  ) => Promise<Submitted & { readonly outcome: OperationOutcome<R> | null }>;
  readonly advance: (ms: number) => void;
  readonly dispose: () => Promise<void>;
};

export type BillingEngineOptions = {
  readonly adapters: readonly MembershipBilling[] | null;
  readonly checkout?: string;
  readonly accountId?: string | null;
  readonly db?: SqlClient;
  readonly onNotify?: (entry: string) => void;
};

export async function openBillingEngine(
  options: BillingEngineOptions
): Promise<BillingEngine> {
  const db = options.db ?? (await openBillingDb());
  const time = createHarnessClock({ startMs: NOW_MS });
  const ports = createHarnessAdapters({ seed: 11 });
  const accountId =
    options.accountId === undefined ? 'acc_1' : options.accountId;
  const notified: string[] = [];
  const services: BillingServices = {
    billing:
      options.adapters === null
        ? null
        : createMembershipProviders({
            all: options.adapters,
            checkout: options.checkout ?? options.adapters[0]!.provider,
          }),
    notifier: () => async (account, label, tables) => {
      const entry = `${account}:${label}:${tables.join(',')}`;
      notified.push(entry);
      options.onNotify?.(entry);
    },
  };
  const executors = mutationExecutorRegistry(billingExecutors(services));
  const mutations = mutationRegistry([
    ...BILLING_OPERATIONS,
  ] as unknown as readonly Mutation<unknown>[]);
  const worker = createOperationWorker({
    db,
    mutations,
    executors,
    now: time.clock.now,
    createId: ports.createId,
    timers: time.timers,
    workerId: 'billing-test-worker',
  });
  let sequence = 0;
  const submit: BillingEngine['submit'] = async (def, args) => {
    sequence += 1;
    const mutationId = `op-${String(sequence)}`;
    const result = await db.transaction((tx) =>
      processMutationsBatch({
        transaction: tx,
        registry: mutations,
        executors,
        auth: {
          actorId: accountId ?? 'anon',
          deviceId: 'device-1',
          accountId,
          isAnon: accountId === null,
        },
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
  const outcomeOf: BillingEngine['outcomeOf'] = async (def, mutationId) => {
    const response = await runQuery(
      {
        db,
        registry: withFrameworkQueries({}),
        runners: withFrameworkRunners({}),
        auth: {
          actorId: accountId ?? 'anon',
          deviceId: 'device-1',
          accountId,
          isAnon: accountId === null,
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
  };
  return {
    db,
    notified,
    submit,
    settle,
    outcomeOf,
    run: async (def, args) => {
      const submitted = await submit(def, args);
      if (submitted.refused !== null) return { ...submitted, outcome: null };
      await settle();
      return {
        ...submitted,
        outcome: await outcomeOf(def, submitted.mutationId),
      };
    },
    advance: (ms) => time.clock.advance(ms),
    dispose: () => db.disconnect(),
  };
}
