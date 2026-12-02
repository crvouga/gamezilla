import { CLIENT_CONFIG_TABLES } from '@libs/app-config-shared-ts/tables';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { liveSessionRunner } from '@libs/observatory-server-ts/live-session-runner';
import { onlineNowRunner } from '@libs/observatory-server-ts/online-now-runner';
import type { SyntheticPopulationPort } from '@libs/observatory-server-ts/ports';
import { UserObservatory } from '@libs/observatory-server-ts/user-observatory';
import { watchLiveSessionExecutor } from '@libs/observatory-server-ts/watch-live-executor';
import { liveSession } from '@libs/observatory-shared-ts/live-session-query';
import { watchLiveSession } from '@libs/observatory-shared-ts/observatory-operations';
import { onlineNow } from '@libs/observatory-shared-ts/online-now-query';
import { OBSERVATORY_SUB } from '@libs/observatory-shared-ts/sub';
import { OBSERVATORY_TABLES } from '@libs/observatory-shared-ts/tables';
import { authorizeAppMutation } from '@libs/permissions-shared-ts/authorize-app-mutation';
import {
  type AppPermission,
  ROLE,
} from '@libs/permissions-shared-ts/permission-catalog';
import {
  DEFAULT_PERMISSION_POLICY,
  permissionPolicyForAdmins,
} from '@libs/permissions-shared-ts/permission-policy';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { mutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type { OperationOutcome } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import {
  operationWireSchema,
  outcomeFromWire,
  validateSync,
} from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { operationOutcomeQuery } from '@pkgs/sync-engine-results-shared-ts/operation-query';
import { resultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { withFrameworkQueries } from '@pkgs/sync-engine-results-shared-ts/with-framework-queries';
import { withFrameworkRunners } from '@pkgs/sync-engine-server-ts/operation-query-runner';
import { createOperationWorker } from '@pkgs/sync-engine-server-ts/operation-worker';
import { processMutationsBatch } from '@pkgs/sync-engine-server-ts/process-mutations-batch';
import { runQuery } from '@pkgs/sync-engine-server-ts/run-query';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import { createHarnessAdapters } from '@pkgs/uuid-shared-ts/harness-adapters';

export const NOW_MS = Date.UTC(2026, 0, 1);
export const OPERATOR = 'operator-1';

export type Caller = 'granted' | 'denied' | 'anonymous';

function policyFor(
  permissions: readonly AppPermission[] | undefined,
  caller: Caller
) {
  if (permissions === undefined)
    return permissionPolicyForAdmins(caller === 'granted' ? [OPERATOR] : []);
  return {
    ...DEFAULT_PERMISSION_POLICY,
    roles: {
      ...DEFAULT_PERMISSION_POLICY.roles,
      [ROLE.admin]: {
        when: { accountId: [OPERATOR] },
        permissions: [...permissions],
      },
    },
  };
}

async function openDb(policy: unknown): Promise<SqlClient> {
  const db = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileSqliteSchema(
    db,
    registerTables([
      ...CLIENT_CONFIG_TABLES,
      ...BILLING_TABLES,
      ...OBSERVATORY_TABLES,
      ...PROFILE_TABLES,
    ])
  );
  await reconcileSqliteSchema(db, syncEngineServerSchema);
  const at = new Date(NOW_MS).toISOString();
  await db.run(sql`INSERT INTO client_config (id, value, created_at, updated_at)
    VALUES ('permission_policy', ${JSON.stringify(policy)}, ${at}, ${at})`);
  return db;
}

function authOf(caller: Caller) {
  const accountId = caller === 'anonymous' ? null : OPERATOR;
  return {
    actorId: accountId ?? 'anon-device',
    deviceId: 'operator-device',
    accountId,
    isAnon: accountId === null,
  };
}

type EngineParts = {
  readonly db: SqlClient;
  readonly time: ReturnType<typeof createHarnessClock>;
  readonly ports: ReturnType<typeof createHarnessAdapters>;
  readonly auth: ReturnType<typeof authOf>;
  readonly mutations: ReturnType<typeof mutationRegistry>;
  readonly executors: ReturnType<typeof mutationExecutorRegistry>;
};

function submitterOf(parts: EngineParts) {
  const { db, time, ports, auth, mutations, executors } = parts;
  let sequence = 0;
  return async (sessionId: string) => {
    sequence += 1;
    const mutationId = `watch-${String(sequence)}`;
    const result = await db.transaction((tx) =>
      processMutationsBatch({
        transaction: tx,
        registry: mutations,
        executors,
        authorize: authorizeAppMutation,
        auth,
        mutations: [
          {
            id: mutationId,
            name: watchLiveSession.name,
            args: JSON.stringify({ sessionId }),
            clientId: 'operator-device',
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
}

function queryDepsOf(parts: EngineParts) {
  return {
    db: parts.db,
    auth: {
      ...parts.auth,
      now: () => new Date(parts.time.clock.now()),
    },
    nextCheckpoint: () => '1',
  };
}

function askerOf(parts: EngineParts, factory: () => SyntheticPopulationPort) {
  const registry = queryRegistry([onlineNow, liveSession]);
  const runners = resultRunnerRegistry([
    onlineNowRunner(factory),
    liveSessionRunner(factory),
  ]);
  return (name: string, params: unknown) =>
    runQuery({ ...queryDepsOf(parts), registry, runners }, { name, params });
}

function outcomeReaderOf(parts: EngineParts) {
  return async (
    mutationId: string
  ): Promise<OperationOutcome<{ online: boolean }>> => {
    const response = await runQuery(
      {
        ...queryDepsOf(parts),
        registry: withFrameworkQueries({}),
        runners: withFrameworkRunners({}),
      },
      { name: operationOutcomeQuery.name, params: { mutationId } }
    );
    if (response.status !== 'ok' || !('result' in response))
      throw new Error(`no operation ${mutationId}`);
    const wire = validateSync(operationWireSchema, response.result.value);
    if (!wire.ok) throw new Error(`malformed operation ${mutationId}`);
    return outcomeFromWire(
      wire.value,
      watchLiveSession.result,
      parts.time.clock.now()
    );
  };
}

export function okValue(response: {
  readonly status: string;
  readonly result?: { readonly value: unknown };
}): unknown {
  if (response.status !== 'ok' || response.result === undefined)
    throw new Error(`the query answered ${response.status}`);
  return response.result.value;
}

export type Engine = Awaited<ReturnType<typeof openObservatoryEngine>>;

type EngineOptions = Parameters<typeof openObservatoryEngine>[0];

export function engineSlot() {
  const opened: Engine[] = [];
  return {
    open: async (options: EngineOptions) => {
      const engine = await openObservatoryEngine(options);
      opened.push(engine);
      return engine;
    },
    current: (): Engine => {
      const engine = opened.at(-1);
      if (engine === undefined) throw new Error('no engine is open');
      return engine;
    },
    disposeAll: async () => {
      for (const engine of opened.splice(0)) await engine.dispose();
    },
  };
}

export async function openObservatoryEngine(options: {
  readonly caller: Caller;
  readonly population: SyntheticPopulationPort;
  readonly permissions?: readonly AppPermission[];
}) {
  const time = createHarnessClock({ startMs: NOW_MS });
  const ports = createHarnessAdapters({ seed: 31 });
  const db = await openDb(policyFor(options.permissions, options.caller));
  const factory = () => options.population;
  const executors = mutationExecutorRegistry([
    watchLiveSessionExecutor(factory),
  ]);
  const parts: EngineParts = {
    db,
    time,
    ports,
    auth: authOf(options.caller),
    mutations: mutationRegistry(await OBSERVATORY_SUB.mutations()),
    executors,
  };
  const worker = createOperationWorker({
    db,
    mutations: parts.mutations,
    executors,
    now: time.clock.now,
    createId: ports.createId,
    timers: time.timers,
    workerId: 'observatory-test-worker',
    authorize: authorizeAppMutation,
  });
  const live = new UserObservatory(db, {
    clock: time.clock,
    createId: ports.createId,
    population: options.population,
    presenceChanged: async () => undefined,
    frameChanged: async () => undefined,
  });
  return {
    db,
    live,
    clock: time.clock,
    submit: submitterOf(parts),
    ask: askerOf(parts, factory),
    outcomeOf: outcomeReaderOf(parts),
    settle: async () => {
      for (let round = 0; round < 20; round += 1)
        if ((await worker.runDue()).processed === 0) return;
    },
    dispose: () => db.disconnect(),
  };
}
