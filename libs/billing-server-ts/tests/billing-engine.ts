import type { BillingServices } from '@libs/billing-server-ts/billing-execution';
import { billingExecutors } from '@libs/billing-server-ts/billing-executors';
import { BILLING_OPERATIONS } from '@libs/billing-shared-ts/billing-operations';
import { authorizeAppMutation } from '@libs/permissions-shared-ts/authorize-app-mutation';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { MembershipBilling } from '@pkgs/billing-root-shared-ts/membership';
import { createMembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { mutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import {
  operationWireSchema,
  outcomeFromWire,
  validateSync,
} from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { operationOutcomeQuery } from '@pkgs/sync-engine-results-shared-ts/operation-query';
import { withFrameworkQueries } from '@pkgs/sync-engine-results-shared-ts/with-framework-queries';
import { withFrameworkRunners } from '@pkgs/sync-engine-server-ts/operation-query-runner';
import { createOperationWorker } from '@pkgs/sync-engine-server-ts/operation-worker';
import { processMutationsBatch } from '@pkgs/sync-engine-server-ts/process-mutations-batch';
import { runQuery } from '@pkgs/sync-engine-server-ts/run-query';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import type { ServerMutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';
import { offerBilling, openBillingDb } from './billing-db';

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

type Auth = {
  readonly actorId: string;
  readonly deviceId: string;
  readonly accountId: string | null;
  readonly isAnon: boolean;
};

type EngineParts = {
  readonly db: SqlClient;
  readonly time: ReturnType<typeof createHarnessClock>;
  readonly ports: ReturnType<typeof createHarnessAdapters>;
  readonly auth: Auth;
};

function billingServicesOf(
  options: BillingEngineOptions,
  notified: string[]
): BillingServices {
  const { adapters } = options;
  if (adapters === null)
    return { billing: null, notifier: notifierInto(options, notified) };
  const first = adapters[0];
  assert.defined(first, 'a billing engine with adapters needs at least one');
  return {
    billing: createMembershipProviders({
      all: adapters,
      checkout: options.checkout ?? first.provider,
    }),
    notifier: notifierInto(options, notified),
  };
}

function notifierInto(
  options: BillingEngineOptions,
  notified: string[]
): BillingServices['notifier'] {
  return () => async (account, label, tables) => {
    const entry = `${account}:${label}:${tables.join(',')}`;
    notified.push(entry);
    options.onNotify?.(entry);
  };
}

function authOf(accountId: string | null): Auth {
  return {
    actorId: accountId ?? 'anon',
    deviceId: 'device-1',
    accountId,
    isAnon: accountId === null,
  };
}

function submitterFor(
  parts: EngineParts,
  registries: {
    readonly mutations: ReturnType<typeof mutationRegistry>;
    readonly executors: ReturnType<typeof mutationExecutorRegistry>;
  }
): BillingEngine['submit'] {
  const { db, time, ports, auth } = parts;
  let sequence = 0;
  return async (def, args) => {
    sequence += 1;
    const mutationId = `op-${String(sequence)}`;
    const result = await db.transaction((tx) =>
      processMutationsBatch({
        transaction: tx,
        registry: registries.mutations,
        executors: registries.executors,
        auth,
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
        authorize: authorizeAppMutation,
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
}

function outcomeReaderFor(parts: EngineParts): BillingEngine['outcomeOf'] {
  const { db, time, auth } = parts;
  return async (def, mutationId) => {
    const response = await runQuery(
      {
        db,
        registry: withFrameworkQueries({}),
        runners: withFrameworkRunners({}),
        auth: { ...auth, now: () => new Date(time.clock.now()) },
        nextCheckpoint: () => '1',
      },
      { name: operationOutcomeQuery.name, params: { mutationId } }
    );
    if (response.status !== 'ok' || !('result' in response))
      throw new Error(`no operation ${mutationId}`);
    const wire = validateSync(operationWireSchema, response.result.value);
    if (!wire.ok) throw new Error(`malformed operation ${mutationId}`);
    return outcomeFromWire(wire.value, def.result, time.clock.now());
  };
}

export async function openBillingEngine(
  options: BillingEngineOptions
): Promise<BillingEngine> {
  const db = options.db ?? (await openBillingDb());
  await offerBilling(db, options.adapters !== null);
  const time = createHarnessClock({ startMs: NOW_MS });
  const ports = createHarnessAdapters({ seed: 11 });
  const accountId =
    options.accountId === undefined ? 'acc_1' : options.accountId;
  const notified: string[] = [];
  const executors = mutationExecutorRegistry(
    billingExecutors(billingServicesOf(options, notified))
  );
  const mutations = mutationRegistry(BILLING_OPERATIONS);
  const worker = createOperationWorker({
    db,
    mutations,
    executors,
    now: time.clock.now,
    createId: ports.createId,
    timers: time.timers,
    workerId: 'billing-test-worker',
  });
  const parts: EngineParts = { db, time, ports, auth: authOf(accountId) };
  const submit = submitterFor(parts, { mutations, executors });
  const outcomeOf = outcomeReaderFor(parts);
  const settle = async (): Promise<void> => {
    for (let round = 0; round < 20; round += 1)
      if ((await worker.runDue()).processed === 0) return;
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

export type EngineScope = {
  readonly open: (options: BillingEngineOptions) => Promise<BillingEngine>;
  readonly closeAll: () => Promise<void>;
};

export function engineScope(): EngineScope {
  const opened: BillingEngine[] = [];
  return {
    open: async (options) => {
      const engine = await openBillingEngine(options);
      opened.push(engine);
      return engine;
    },
    closeAll: async () => {
      for (const engine of opened.splice(0)) await engine.dispose();
    },
  };
}
