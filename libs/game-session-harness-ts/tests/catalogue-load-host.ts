import { drainAndNotifyOutbox } from '@libs/app-root-server-ts/outbox-drain';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import {
  catalogueLoadId,
  catalogueSourcePartKey,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import {
  startCatalogueLoad,
  stopCatalogueLoad,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load-mutations';
import { PUZZLE_CATALOGUE_SUB } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load-sub';
import { catalogueLoadServers } from '@libs/game-puzzle-server-ts/catalogue-load-server';
import { GAME_PUZZLE_SUB } from '@libs/game-puzzle-shared-ts/sub';
import { authorizeAppMutation } from '@libs/permissions-shared-ts/authorize-app-mutation';
import { permissionPolicyForAdmins } from '@libs/permissions-shared-ts/permission-policy';
import { uniqueTables } from '@libs/permissions-shared-ts/world';
import { reconcilePostgresSchema } from '@pkgs/db-schema-postgres-shared-ts/reconcile-postgres-schema';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { writeUtf8 } from '@pkgs/object-store-root-shared-ts/helpers';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { reconcileOutboxPostgres } from '@pkgs/outbox-shared-ts/reconcile';
import { openConcurrentPostgres } from '@pkgs/sql-client-root-harness-ts/open-concurrent-postgres';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type {
  Mutation,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { syncEngineServerSchema } from '@pkgs/sync-engine-shared-ts/tables';
import { wrapMutationDb } from '@pkgs/sync-engine-shared-ts/wrap-mutation-db';
import { PILE_GAMES, PILE_HEADER, PILE_OFFER } from './pile-catalogue-game';

const AT = '2026-10-14T12:00:00.000Z';
export const HEADER = PILE_HEADER;
export const SAMPLE = 'one,pile:7:black,take1,1275,';
export const BROKEN_LINE = ['take1,', 'take1 bad,'] as const;
const SOURCE = PILE_OFFER.source.key;

type ConcurrentPostgres = Awaited<ReturnType<typeof openConcurrentPostgres>>;

export async function openCatalogueLoadHost() {
  const postgres = await openConcurrentPostgres('pool');
  try {
    await reconcilePostgresSchema(
      postgres.admin,
      registerTables(
        uniqueTables([
          ...BILLING_TABLES,
          ...GAME_PUZZLE_SUB.tables,
          ...PUZZLE_CATALOGUE_SUB.tables,
        ])
      ),
      postgres.dbScope
    );
    await reconcilePostgresSchema(
      postgres.admin,
      syncEngineServerSchema,
      postgres.dbScope
    );
    await reconcileOutboxPostgres(postgres.db, {
      dbScope: postgres.dbScope,
      alreadyInTransaction: false,
    });
    await postgres.db.run(sql`INSERT INTO client_config (id, value, created_at, updated_at)
      VALUES ('permission_policy', ${JSON.stringify(permissionPolicyForAdmins(['manager', 'other-manager']))}, ${AT}, ${AT})`);
    return catalogueLoadHost(postgres);
  } catch (error) {
    await postgres[Symbol.asyncDispose]();
    throw error;
  }
}

function catalogueEnv(createId: () => string) {
  return (actorId: string): MutationEnv => ({
    actorId,
    accountId: actorId,
    deviceId: 'phone',
    isAnon: false,
    now: () => new Date(AT),
    createId,
  });
}

function catalogueRunner(
  postgres: ConcurrentPostgres,
  env: ReturnType<typeof catalogueEnv>
) {
  return <A>(mutation: Mutation<A>, args: A, actorId = 'manager') =>
    postgres.db.transaction(async (tx) => {
      const mutationEnv = env(actorId);
      const wrapped = wrapMutationDb(tx, mutationEnv).tx;
      await authorizeAppMutation({
        name: mutation.name,
        args,
        tx: wrapped,
        env: mutationEnv,
        serverNow: mutationEnv.now,
      });
      await mutation.run({ tx: wrapped, env: mutationEnv }, args);
    });
}

function pileOutboxRegistry(): OutboxConsumerRegistry {
  const registry = new OutboxConsumerRegistry();
  for (const server of catalogueLoadServers(PILE_GAMES))
    server.registerOutbox?.(registry);
  return registry;
}

type OutboxWiring = {
  readonly store: ObjectStoreImplInMemory;
  readonly clock: { now: () => number };
  readonly createId: () => string;
  readonly registry: OutboxConsumerRegistry;
  readonly published: { topic: string; data: unknown }[];
};

function notifyingDrain(postgres: ConcurrentPostgres, wiring: OutboxWiring) {
  let checkpoint = 0;
  return () =>
    drainAndNotifyOutbox({
      db: postgres.db,
      nextCheckpoint: () => String(++checkpoint),
      clock: wiring.clock,
      createId: wiring.createId,
      consumerRegistry: wiring.registry,
      topicMap: {
        ...GAME_PUZZLE_SUB.topicMap,
        ...PUZZLE_CATALOGUE_SUB.topicMap,
      },
      objectStore: wiring.store,
      pubsub: {
        publish: async (topic, data) => {
          wiring.published.push({ topic, data });
        },
        subscribe: () => () => {},
        status: () => 'connected',
        onStatus: () => () => {},
        close() {},
      },
    });
}

function uploadSteps(
  store: ObjectStoreImplInMemory,
  run: ReturnType<typeof catalogueRunner>
) {
  return {
    stage: (uploadId: string, part: number, content: string) =>
      writeUtf8(
        store,
        catalogueSourcePartKey(SOURCE, uploadId, part),
        content,
        'text/csv'
      ),
    start: (uploadId: string, chunks = 1, actorId = 'manager') =>
      run(
        startCatalogueLoad,
        {
          namespace: PILE_OFFER.namespace,
          source: SOURCE,
          uploadId,
          sourceId: uploadId,
          filename: 'pile.csv',
          chunks,
        },
        actorId
      ),
    stop: (uploadId: string, actorId = 'manager') =>
      run(stopCatalogueLoad, { uploadId }, actorId),
  };
}

function catalogueLoadHost(postgres: ConcurrentPostgres) {
  const store = new ObjectStoreImplInMemory();
  let id = 0;
  const createId = () => `id-${++id}`;
  const clock = { now: () => Date.parse(AT) };
  const env = catalogueEnv(createId);
  const run = catalogueRunner(postgres, env);
  const registry = pileOutboxRegistry();
  const published: { topic: string; data: unknown }[] = [];
  return {
    published,
    drainAndNotify: notifyingDrain(postgres, {
      store,
      clock,
      createId,
      registry,
      published,
    }),
    ...postgres,
    store,
    env,
    run,
    ...uploadSteps(store, run),
    drain: () =>
      drainOutbox({
        db: postgres.db,
        clock,
        createId,
        registry,
        limit: 1,
        objectStore: store,
        wrapConsumerTx: (tx) => wrapMutationDb(tx, env('manager')).tx,
      }),
    job: async () =>
      (
        await postgres.db.query(
          sql<{
            error: string | null;
            status: string;
          }>`SELECT * FROM chess_puzzle_load WHERE id = ${catalogueLoadId(PILE_OFFER.namespace)}`
        )
      )[0],
  };
}
