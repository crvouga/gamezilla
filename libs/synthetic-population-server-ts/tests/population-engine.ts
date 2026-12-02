import { ClientConfigKey } from '@libs/app-config-shared-ts/client-config-keys';
import { authorizeAppMutation } from '@libs/permissions-shared-ts/authorize-app-mutation';
import type {
  AppLimit,
  AppPermission,
  AppPolicyKey,
} from '@libs/permissions-shared-ts/permission-catalog';
import { ROLE } from '@libs/permissions-shared-ts/permission-catalog';
import { permissionPolicyForAdmins } from '@libs/permissions-shared-ts/permission-policy';
import { SYNTHETIC_POPULATION_OPERATIONS } from '@libs/synthetic-population-shared-ts/population-operations';
import { SYNTHETIC_POPULATION_QUERIES } from '@libs/synthetic-population-shared-ts/population-queries';
import { definePolicy } from '@pkgs/permissions-shared-ts/policy';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { mutationExecutorRegistry } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import {
  type OperationOutcome,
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
import type { ServerMutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';
import type { ResultQueryDef } from '@pkgs/sync-engine-shared-ts/result-query';
import { syntheticPopulationExecutors } from '../src/population-executors';
import { SYNTHETIC_POPULATION_RUNNERS } from '../src/population-query-runners';
import type { PopulationFixture } from './synthetic-population-fixture';

export type { PopulationFixture };

export type Actor = {
  readonly accountId: string;
  readonly deviceId: string;
};

export const ADMIN: Actor = {
  accountId: 'admin-account',
  deviceId: 'admin-device',
};
export const PERSON: Actor = {
  accountId: 'person-account',
  deviceId: 'person-device',
};

export type Submitted = {
  readonly mutationId: string;
  readonly refused: { readonly code: string; readonly message: string } | null;
};

export async function grantAdministration(
  f: PopulationFixture,
  accountIds: readonly string[],
  only?: readonly AppPermission[]
): Promise<void> {
  const full = permissionPolicyForAdmins(accountIds);
  const admin = full.roles[ROLE.admin];
  const policy =
    only === undefined || admin === undefined
      ? full
      : definePolicy<AppPolicyKey, AppLimit>({
          ...full,
          roles: {
            ...full.roles,
            [ROLE.admin]: { ...admin, permissions: [...only] },
          },
        });
  const at = new Date(f.clock.now()).toISOString();
  await f.db.run(sql`INSERT INTO client_config (id, value, created_at, updated_at)
    VALUES (${ClientConfigKey.permissionPolicy}, ${JSON.stringify(policy)}, ${at}, ${at})
    ON CONFLICT(id) DO UPDATE SET value = excluded.value`);
}

type Auth = {
  readonly actorId: string;
  readonly deviceId: string;
  readonly accountId: string;
  readonly isAnon: false;
};

function authOf(actor: Actor): Auth {
  return {
    actorId: actor.accountId,
    deviceId: actor.deviceId,
    accountId: actor.accountId,
    isAnon: false,
  };
}

function queryDeps(f: PopulationFixture, auth: Auth) {
  return {
    db: f.db,
    auth: { ...auth, now: () => new Date(f.clock.now()) },
    nextCheckpoint: () => '1',
  };
}

function submitterOf(f: PopulationFixture, actor: Actor) {
  const executors = mutationExecutorRegistry(syntheticPopulationExecutors());
  const mutations = mutationRegistry(SYNTHETIC_POPULATION_OPERATIONS);
  const worker = createOperationWorker({
    db: f.db,
    mutations,
    executors,
    now: f.clock.now,
    createId: f.createId,
    timers: f.timers,
    workerId: 'population-test-worker',
    authorize: authorizeAppMutation,
  });
  const submit = async <A, R>(
    def: ServerMutation<string, A, R>,
    args: unknown
  ): Promise<Submitted> => {
    const sequence = f.nextSequence();
    const mutationId = `op-${String(sequence)}`;
    const result = await f.db.transaction((tx) =>
      processMutationsBatch({
        transaction: tx,
        registry: mutations,
        executors,
        auth: authOf(actor),
        authorize: authorizeAppMutation,
        mutations: [
          {
            id: mutationId,
            name: def.name,
            args: JSON.stringify(args),
            clientId: actor.deviceId,
            seq: sequence,
            createdAt: new Date(f.clock.now()).toISOString(),
            originTraceparent: null,
          },
        ],
        now: f.clock.now,
        createId: f.createId,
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
    for (let round = 0; round < 40; round += 1)
      if ((await worker.runDue()).processed === 0) return;
  };
  return { submit, settle };
}

function readerOf(f: PopulationFixture, actor: Actor) {
  const auth = authOf(actor);
  const queryAs = async (name: string, params: unknown) =>
    runQuery(
      {
        ...queryDeps(f, auth),
        registry: queryRegistry(SYNTHETIC_POPULATION_QUERIES),
        runners: resultRunnerRegistry(SYNTHETIC_POPULATION_RUNNERS),
      },
      { name, params }
    );
  const read = async <P, R>(
    def: ResultQueryDef<string, P, R>,
    params: P
  ): Promise<R | 'denied'> => {
    const response = await queryAs(def.name, params);
    if (response.status === 'denied') return 'denied';
    if (response.status !== 'ok' || !('result' in response))
      throw new Error(`unexpected ${response.status}`);
    const parsed = validateSync(def.result, response.result.value);
    if (!parsed.ok) throw new Error(`${def.name} returned an invalid result`);
    return parsed.value;
  };
  const readGranted = async <P, R>(
    def: ResultQueryDef<string, P, R>,
    params: P
  ): Promise<R> => {
    const result = await read(def, params);
    if (result === 'denied') throw new Error('denied');
    return result;
  };
  return { read, readGranted, queryAs };
}

function outcomeReaderOf(f: PopulationFixture, actor: Actor) {
  return async <A, R>(
    def: ServerMutation<string, A, R>,
    mutationId: string
  ): Promise<OperationOutcome<R>> => {
    const response = await runQuery(
      {
        ...queryDeps(f, authOf(actor)),
        registry: withFrameworkQueries({}),
        runners: withFrameworkRunners({}),
      },
      { name: operationOutcomeQuery.name, params: { mutationId } }
    );
    if (response.status !== 'ok' || !('result' in response))
      throw new Error(`no operation ${mutationId}`);
    const wire = validateSync(operationWireSchema, response.result.value);
    if (!wire.ok) throw new Error(`operation ${mutationId} is malformed`);
    return outcomeFromWire(wire.value, def.result, f.clock.now());
  };
}

export function populationEngine(f: PopulationFixture, actor: Actor) {
  const { submit, settle } = submitterOf(f, actor);
  const outcomeOf = outcomeReaderOf(f, actor);
  const run = async <A, R>(
    def: ServerMutation<string, A, R>,
    args: unknown
  ) => {
    const submitted = await submit(def, args);
    if (submitted.refused !== null) return { ...submitted, outcome: null };
    await settle();
    return {
      ...submitted,
      outcome: await outcomeOf(def, submitted.mutationId),
    };
  };
  return { submit, settle, run, outcomeOf, ...readerOf(f, actor) };
}

export type PopulationEngine = ReturnType<typeof populationEngine>;
