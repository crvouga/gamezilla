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
  type OperationWire,
  outcomeFromWire,
} from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { operationOutcomeQuery } from '@pkgs/sync-engine-results-shared-ts/operation-query';
import { resultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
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
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';
import type { ResultQueryDef } from '@pkgs/sync-engine-shared-ts/result-query';
import { syntheticPopulationExecutors } from '../src/population-executors';
import { SYNTHETIC_POPULATION_RUNNERS } from '../src/population-query-runners';
import type { syntheticPopulationFixture } from './synthetic-population-fixture';

export type PopulationFixture = Awaited<
  ReturnType<typeof syntheticPopulationFixture>
>;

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

let sequence = 0;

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

export function populationEngine(f: PopulationFixture, actor: Actor) {
  const executors = mutationExecutorRegistry(syntheticPopulationExecutors());
  const mutations = mutationRegistry([
    ...SYNTHETIC_POPULATION_OPERATIONS,
  ] as unknown as readonly Mutation<unknown>[]);
  const auth = {
    actorId: actor.accountId,
    deviceId: actor.deviceId,
    accountId: actor.accountId,
    isAnon: false,
  };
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
    sequence += 1;
    const mutationId = `op-${String(sequence)}`;
    const result = await f.db.transaction((tx) =>
      processMutationsBatch({
        transaction: tx,
        registry: mutations,
        executors,
        auth,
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
  const queryAs = async (name: string, params: unknown) =>
    runQuery(
      {
        db: f.db,
        registry: queryRegistry(SYNTHETIC_POPULATION_QUERIES),
        runners: resultRunnerRegistry(SYNTHETIC_POPULATION_RUNNERS),
        auth: { ...auth, now: () => new Date(f.clock.now()) },
        nextCheckpoint: () => '1',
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
    return response.result.value as R;
  };
  const outcomeOf = async <A, R>(
    def: ServerMutation<string, A, R>,
    mutationId: string
  ): Promise<OperationOutcome<R>> => {
    const response = await runQuery(
      {
        db: f.db,
        registry: withFrameworkQueries({}),
        runners: withFrameworkRunners({}),
        auth: { ...auth, now: () => new Date(f.clock.now()) },
        nextCheckpoint: () => '1',
      },
      { name: operationOutcomeQuery.name, params: { mutationId } }
    );
    if (response.status !== 'ok' || !('result' in response))
      throw new Error(`no operation ${mutationId}`);
    return outcomeFromWire(
      response.result.value as OperationWire,
      def.result,
      f.clock.now()
    );
  };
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
  return { submit, settle, read, run, outcomeOf, queryAs };
}
