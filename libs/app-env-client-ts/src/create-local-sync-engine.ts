import {
  createAppSyncLifecycle,
  type DisposableAppLifecycle,
} from '@libs/app-root-shared-ts/app-sync-lifecycle';
import {
  pubsubUrlHolderFor,
  releasePubSubUrlForDatabase,
} from '@libs/app-root-shared-ts/pubsub-url-holder';
import type { SyncLeasePort } from '@libs/app-root-shared-ts/sync-lease-port';
import { tryAcquireSyncOwnerLease } from '@libs/app-root-shared-ts/sync-owner-lock';
import { localSyncActor } from '@libs/auth-shared-ts/auth-context';
import type { ConfigService } from '@libs/auth-shared-ts/config-service-types';
import type { ModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import type { ComposedSubs } from '@libs/sub-shared-ts/compose';
import type { ChannelsCtx, OpenSqlClient } from '@libs/sub-shared-ts/sync';
import { defaultEntryChannel } from '@libs/sub-shared-ts/sync';
import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { NetworkStatePort } from '@pkgs/device-shared-ts/network-state';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { WebSqlClient } from '@pkgs/sql-client-sqlite-web-client-ts/web-sql-client';
import { createLocalSyncEngine } from '@pkgs/sync-engine-client-ts/create-local-sync-engine';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import type {
  GetFreshAuthToken,
  SyncClientAuth,
} from '@pkgs/sync-engine-client-ts/sync-http-client';
import { SyncApiAuthError } from '@pkgs/sync-engine-client-ts/sync-http-client';
import { prewarmSpecs } from '@pkgs/sync-engine-results-shared-ts/session-queries';
import type { AppLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import type { MutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { CreateId, Random } from '@pkgs/uuid-shared-ts/create-id';
import { traceBrowserStartup } from './browser-boundaries';
import {
  type ClientPubSubArgs,
  readPubSubUrlFromLocalDb,
  sessionPubSubCredentials,
} from './create-client-pubsub';
import { initializeWithOwnerHandoff } from './initialize-with-owner-handoff';
import { openMainSqlClient } from './open-main-sql-client';
import type { SyncApiFetch } from './sync-api';
import {
  appBlobTransport,
  postAppQueries,
  postMutationBatch,
} from './sync-api';

export type CreateAppLocalSyncEngineArgs = {
  readonly loadApp: () => Promise<ComposedSubs>;
  readonly config: ConfigService;
  readonly fetchFn: SyncApiFetch;
  readonly userId: string;
  readonly databaseName: string;
  readonly getFreshAuthToken: GetFreshAuthToken;
  readonly auth: SyncClientAuth;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly createId: CreateId;
  readonly random: Random;
  readonly network: NetworkStatePort;
  readonly lifecycle?: AppLifecycle | undefined;
  readonly moderation: ModerationRules;
  readonly mutationRegistry?: MutationRegistry | undefined;
  readonly loadMutationRegistry?: (() => Promise<MutationRegistry>) | undefined;
  readonly openSqlClient?: OpenSqlClient | undefined;
  readonly syncLease?: SyncLeasePort | undefined;
  readonly createPubSub: (args: ClientPubSubArgs) => PubSub | null;
  readonly canSubscribe?:
    | ((topic: Topic, ctx: ChannelsCtx) => boolean)
    | undefined;
  readonly waitUntilAvailable?:
    | ((signal?: AbortSignal | null) => Promise<void>)
    | undefined;
};

export type CreateAppLocalSyncEnginePoolArgs = Omit<
  CreateAppLocalSyncEngineArgs,
  'mutationRegistry' | 'loadMutationRegistry'
>;

function mutationEnv(args: CreateAppLocalSyncEngineArgs, app: ComposedSubs) {
  return {
    ...localSyncActor({
      accountId: args.auth.getAccountId(),
      deviceId: args.auth.getDeviceId() ?? '',
      userId: args.userId,
      sessionToken: args.auth.getSessionToken(),
    }),
    now: () => new Date(args.clock.now()),
    createId: args.createId,
    contentRules: args.moderation.current(),
    turnGames: app.turnGames,
  };
}

function sessionQuerySpecs(
  args: CreateAppLocalSyncEngineArgs,
  app: ComposedSubs
) {
  return [
    ...app.sessionQueries.map((name) => ({ name, params: {} })),
    ...prewarmSpecs(app.queries, {
      actorId: mutationEnv(args, app).actorId,
    }),
  ];
}

function createMembershipChannels(args: {
  readonly auth: SyncClientAuth;
  readonly userId: string;
}): {
  readonly getChannelsCtx: () => ChannelsCtx;
  readonly onBindTopicRefresh: (refresh: () => void) => void;
} {
  return {
    onBindTopicRefresh: (_refresh) => undefined,
    getChannelsCtx: () => ({
      actorId: args.auth.getAccountId() ?? args.userId,
    }),
  };
}

function pushOptions(
  args: CreateAppLocalSyncEngineArgs,
  app: ComposedSubs,
  pushCtx: ReturnType<typeof createMembershipChannels>,
  pubsubUrlHolder: { url: string | null }
) {
  return {
    push: {
      queryRegistry: app.queries,
      createPubSub: () => {
        const url = pubsubUrlHolder.url?.trim() ?? '';
        return args.createPubSub({
          url,
          credentials: sessionPubSubCredentials({
            auth: args.auth,
            getFreshAuthToken: args.getFreshAuthToken,
          }),
          timers: args.timers,
          random: args.random,
          logger: createLogger({ name: 'pubsub', now: args.clock.now }),
        });
      },
      getChannelsCtx: pushCtx.getChannelsCtx,
      onBindTopicRefresh: pushCtx.onBindTopicRefresh,
      rowImageFanout: true,
      topicMap: app.topicMap,
      defaultEntryChannel,
      ...(args.canSubscribe !== undefined
        ? { canSubscribe: args.canSubscribe }
        : {}),
    },
  };
}

async function openAppLocalDb(
  args: CreateAppLocalSyncEngineArgs
): Promise<SqlClient> {
  if (
    args.openSqlClient === undefined &&
    args.databaseName.startsWith('harness_')
  ) {
    throw new Error(
      `createAppLocalSyncEngine: refusing OPFS open for harness database "${args.databaseName}" — inject openSqlClient`
    );
  }
  if (args.openSqlClient === undefined) {
    return openMainSqlClient(
      args.userId,
      args.timers,
      createLogger({ name: 'sqlite-web', now: args.clock.now })
    );
  }
  return args.openSqlClient({
    userId: args.userId,
    databaseName: args.databaseName,
  });
}

type ResettableSqlClient = SqlClient & Pick<WebSqlClient, 'resetDatabase'>;

type ChangeNotifyingSqlClient = SqlClient & Pick<WebSqlClient, 'onChanged'>;

function isResettableSqlClient(db: SqlClient): db is ResettableSqlClient {
  return 'resetDatabase' in db && typeof db.resetDatabase === 'function';
}

function isChangeNotifyingSqlClient(
  db: SqlClient
): db is ChangeNotifyingSqlClient {
  return 'onChanged' in db && typeof db.onChanged === 'function';
}

async function deleteEngineDatabase(
  args: CreateAppLocalSyncEngineArgs,
  db: SqlClient
): Promise<void> {
  if (isResettableSqlClient(db)) {
    await db.resetDatabase();
    return;
  }
  throw new Error(
    `createAppLocalSyncEngine: database "${args.databaseName}" cannot be reset (no resetDatabase on client)`
  );
}

function webChangeBridge(db: SqlClient) {
  if (!isChangeNotifyingSqlClient(db)) return {};
  const onChanged = db.onChanged;
  return {
    subscribeExternalDbChanged: (listener: () => void) =>
      onChanged(() => {
        listener();
      }),
  };
}

function buildEngine(params: {
  readonly args: CreateAppLocalSyncEngineArgs;
  readonly app: ComposedSubs;
  readonly db: SqlClient;
  readonly isOwner: boolean;
  readonly lifecycle: DisposableAppLifecycle;
}): Promise<SyncEngine> {
  const { args, app, db, isOwner, lifecycle } = params;
  const pushCtx = createMembershipChannels({
    auth: args.auth,
    userId: args.userId,
  });
  const pubsubUrlHolder = pubsubUrlHolderFor(args.databaseName);
  return createLocalSyncEngine({
    db,
    localSchema: {
      domainSchema: app.schema,
      cacheTableNames: app.tableNames,
    },
    ...(args.mutationRegistry !== undefined
      ? { mutationRegistry: args.mutationRegistry }
      : { loadMutationRegistry: args.loadMutationRegistry }),
    ...(app.surfacedMutationNames !== undefined
      ? { surfacedMutationNames: app.surfacedMutationNames }
      : {}),
    getMutationEnv: () => mutationEnv(args, app),
    getClientId: () => args.auth.getDeviceId() ?? args.databaseName,
    queryRegistry: app.queries,
    sessionQueries: sessionQuerySpecs(args, app),
    postQueries: (requests) => postAppQueries({ ...args, requests }),
    postMutations: (mutations) => postMutationBatch({ ...args, mutations }),
    blobs: appBlobTransport(args),
    isAuthRevoked: (error) =>
      error instanceof SyncApiAuthError && error.reason === 'revoked',
    deleteDatabase: () => deleteEngineDatabase(args, db),
    lifecycle,
    now: args.clock.now,
    timers: args.timers,
    createId: args.createId,
    enableMutationUpload: isOwner,
    ...(args.waitUntilAvailable !== undefined
      ? { waitUntilAvailable: args.waitUntilAvailable }
      : {}),
    ...webChangeBridge(db),
    ...(isOwner ? pushOptions(args, app, pushCtx, pubsubUrlHolder) : {}),
  });
}

async function acquireSyncLease(args: CreateAppLocalSyncEngineArgs) {
  if (args.syncLease !== undefined) {
    return args.syncLease.acquire(args.databaseName);
  }
  return tryAcquireSyncOwnerLease(args.databaseName);
}

async function readPubSubUrl(db: SqlClient): Promise<string | null> {
  try {
    return await readPubSubUrlFromLocalDb(db);
  } catch {
    return null;
  }
}

const UNUSABLE_DEVICE_DATA =
  /SQLITE_(?:CORRUPT|NOTADB)|disk image is malformed|file is not a database/iu;

function isUnusableDeviceData(error: unknown): boolean {
  return error instanceof Error && UNUSABLE_DEVICE_DATA.test(error.message);
}

const DISPOSABLE_SQLITE = deferredModule(
  () => import('@pkgs/sql-client-sqlite-root-shared-ts/impl-mockingbird-sqlite')
);

async function openDisposableSqlClient(
  args: CreateAppLocalSyncEngineArgs,
  reason: unknown
): Promise<SqlClient> {
  createLogger({ name: 'local-database', now: args.clock.now }).warn(
    'device data is unusable: opening on a disposable database',
    { error: reason instanceof Error ? reason.message : String(reason) }
  );
  const { SqlClientImplMockingbirdSqlite } = await DISPOSABLE_SQLITE.load();
  const client = SqlClientImplMockingbirdSqlite.open();
  await client.connect();
  return client;
}

type OpenedEngine = { readonly engine: SyncEngine; readonly db: SqlClient };

type DurableOpen = {
  readonly result: PromiseSettledResult<SqlClient>;
  readonly held: { db?: SqlClient | undefined };
  readonly isOwner: boolean;
};

async function buildOnUsableDb(
  args: CreateAppLocalSyncEngineArgs,
  app: ComposedSubs,
  durable: DurableOpen,
  lifecycle: DisposableAppLifecycle
): Promise<OpenedEngine> {
  const { result, held } = durable;
  try {
    if (result.status === 'rejected') throw result.reason;
    const db = result.value;
    const engine = await traceBrowserStartup('db.migrate', () =>
      initializeWithOwnerHandoff(
        db,
        () =>
          buildEngine({
            args,
            app,
            db,
            isOwner: durable.isOwner,
            lifecycle,
          }),
        () =>
          createLogger({ name: 'local-database', now: args.clock.now }).warn(
            'database owner exited during startup: reconnecting saved data'
          )
      )
    );
    return { engine, db };
  } catch (error: unknown) {
    if (!isUnusableDeviceData(error)) throw error;
    await held.db?.disconnect().catch(() => undefined);
    const db = await openDisposableSqlClient(args, error);
    held.db = db;
    return {
      engine: await buildEngine({ args, app, db, isOwner: true, lifecycle }),
      db,
    };
  }
}

export async function createAppLocalSyncEngine(
  args: CreateAppLocalSyncEngineArgs
): Promise<SyncEngine> {
  const syncLease = await traceBrowserStartup('client.boot.lease', () =>
    acquireSyncLease(args)
  );
  const lifecycle = createAppSyncLifecycle(args.network, args.lifecycle);
  const held: { db?: SqlClient | undefined } = {};
  try {
    const [appResult, dbResult] = await Promise.allSettled([
      traceBrowserStartup('client.boot.app', args.loadApp),
      openAppLocalDb(args),
    ]);
    if (dbResult.status === 'fulfilled') held.db = dbResult.value;
    else if (!isUnusableDeviceData(dbResult.reason)) throw dbResult.reason;
    if (appResult.status === 'rejected') throw appResult.reason;
    const { engine, db } = await buildOnUsableDb(
      args,
      appResult.value,
      {
        result: dbResult,
        held,
        isOwner: syncLease.isOwner,
      },
      lifecycle
    );
    pubsubUrlHolderFor(args.databaseName).url = await traceBrowserStartup(
      'client.boot.config',
      () => readPubSubUrl(db)
    );
    const disconnect = engine.disconnect.bind(engine);
    return {
      ...engine,
      ensurePush: () => {
        void readPubSubUrl(db).then((url) => {
          pubsubUrlHolderFor(args.databaseName).url = url;
          engine.ensurePush();
        });
      },
      disconnect: async () => {
        try {
          await disconnect();
        } finally {
          releasePubSubUrlForDatabase(args.databaseName);
          lifecycle.dispose();
          syncLease.release();
        }
      },
    };
  } catch (error: unknown) {
    releasePubSubUrlForDatabase(args.databaseName);
    lifecycle.dispose();
    await held.db?.disconnect().catch(() => undefined);
    syncLease.release();
    throw error;
  }
}
