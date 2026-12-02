import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { HarnessClient } from './client';
import { buildHarnessClient } from './client-factory';
import { HarnessProcessDied } from './durable-crash-points';
import { createHarnessHttpClient } from './http-bridge';
import { fireCrashIfArmed, wireMutateCrashArm } from './lifecycle';
import { SERVER_HTTP } from './traffic';
import type { AddClientArgs, BootedHarnessKernel, ClientMeta } from './types';

async function waitForSessionSync(
  scheduler: BootedHarnessKernel['scheduler'],
  handle: HarnessClient,
  clientId: string
): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  let synced = false;
  const sessionSync = handle.engine.waitForFirstSync().then(() => {
    synced = true;
  });
  const ok = await scheduler.runUntil(() => synced, {
    maxVirtualMs: 30_000,
    maxSteps: 50_000,
  });
  if (!ok) {
    throw new Error(`SyncHarnessRuntime: session sync timeout for ${clientId}`);
  }
  await sessionSync;
}

function pickCarry<T>(
  next: T | undefined,
  prior: T | undefined
): { readonly value: T } | undefined {
  if (next !== undefined) return { value: next };
  if (prior !== undefined) return { value: prior };
  return undefined;
}

type StickySchemaArgs = Pick<
  AddClientArgs,
  | 'localSchema'
  | 'mutationRegistry'
  | 'queryRegistry'
  | 'sessionQuery'
  | 'schemaEpoch'
>;

function stickyFromSharedDb(
  ctx: BootedHarnessKernel,
  existingDb: AddClientArgs['existingDb']
): StickySchemaArgs {
  if (existingDb === undefined) return {};
  for (const [id, handle] of ctx.clients) {
    if (handle.dbBundle.serial !== existingDb.serial) continue;
    const meta = ctx.metas.get(id);
    if (meta === undefined) return {};
    return {
      ...(meta.lastLocalSchema !== undefined
        ? { localSchema: meta.lastLocalSchema }
        : {}),
      ...(meta.lastMutationRegistry !== undefined
        ? { mutationRegistry: meta.lastMutationRegistry }
        : {}),
      ...(meta.lastQueryRegistry !== undefined
        ? { queryRegistry: meta.lastQueryRegistry }
        : {}),
      ...(meta.lastSessionQuery !== undefined
        ? { sessionQuery: meta.lastSessionQuery }
        : {}),
      ...(meta.lastSchemaEpoch !== undefined
        ? { schemaEpoch: meta.lastSchemaEpoch }
        : {}),
    };
  }
  return {};
}

function definedOrAbsent<K extends string, V>(
  key: K,
  value: V | undefined
): { [P in K]?: V } {
  const field: { [P in K]?: V } = {};
  if (value !== undefined) field[key] = value;
  return field;
}

function withSharedDbSticky(
  ctx: BootedHarnessKernel,
  clientArgs: AddClientArgs
): AddClientArgs {
  const sticky = stickyFromSharedDb(ctx, clientArgs.existingDb);
  return {
    ...clientArgs,
    ...definedOrAbsent(
      'localSchema',
      clientArgs.localSchema ?? sticky.localSchema
    ),
    ...definedOrAbsent(
      'mutationRegistry',
      clientArgs.mutationRegistry ?? sticky.mutationRegistry
    ),
    ...definedOrAbsent(
      'queryRegistry',
      clientArgs.queryRegistry ?? sticky.queryRegistry
    ),
    ...definedOrAbsent(
      'sessionQuery',
      clientArgs.sessionQuery ?? sticky.sessionQuery
    ),
    ...definedOrAbsent(
      'schemaEpoch',
      clientArgs.schemaEpoch ?? sticky.schemaEpoch
    ),
  };
}

function registerClientMeta(
  ctx: BootedHarnessKernel,
  clientArgs: AddClientArgs
): { readonly actorId: string; readonly deviceId: string } {
  const actorId = clientArgs.actorId ?? clientArgs.id;
  const deviceId = `device:${clientArgs.id}`;
  const prior = ctx.metas.get(clientArgs.id);
  const schema = pickCarry(clientArgs.localSchema, prior?.lastLocalSchema);
  const mutations = pickCarry(
    clientArgs.mutationRegistry,
    prior?.lastMutationRegistry
  );
  const queries = pickCarry(clientArgs.queryRegistry, prior?.lastQueryRegistry);
  const session = pickCarry(clientArgs.sessionQuery, prior?.lastSessionQuery);
  const epoch = pickCarry(clientArgs.schemaEpoch, prior?.lastSchemaEpoch);
  const meta: ClientMeta = {
    id: clientArgs.id,
    actorId,
    deviceId,
    ...(prior?.lastDbBundle !== undefined
      ? { lastDbBundle: prior.lastDbBundle }
      : {}),
    ...(schema !== undefined ? { lastLocalSchema: schema.value } : {}),
    ...(mutations !== undefined
      ? { lastMutationRegistry: mutations.value }
      : {}),
    ...(queries !== undefined ? { lastQueryRegistry: queries.value } : {}),
    ...(session !== undefined ? { lastSessionQuery: session.value } : {}),
    ...(epoch !== undefined ? { lastSchemaEpoch: epoch.value } : {}),
  };
  ctx.metas.set(clientArgs.id, meta);
  ctx.authByDevice.set(deviceId, meta);
  if (!ctx.authStatusByDevice.has(deviceId)) {
    ctx.authStatusByDevice.set(deviceId, 'valid');
  }
  return { actorId, deviceId };
}

function createPubSubFactory(
  ctx: BootedHarnessKernel,
  pubEndpoint: string
): {
  readonly createPubSub: () => PubSub;
  readonly pubsubRemakeCount: () => number;
  readonly subscribedTopics: () => readonly string[];
} {
  let pubsubInstance: PubSub | null = null;
  let remakeCount = 0;
  return {
    createPubSub: () => {
      remakeCount += 1;
      pubsubInstance?.close();
      pubsubInstance = ctx.broker.createPubSub(pubEndpoint);
      return pubsubInstance;
    },
    pubsubRemakeCount: () => remakeCount,
    subscribedTopics: () => ctx.broker.subscribedTopics(pubEndpoint),
  };
}

function createClientHttp(
  ctx: BootedHarnessKernel,
  clientArgs: AddClientArgs
): ReturnType<typeof createHarnessHttpClient> {
  return createHarnessHttpClient({
    network: ctx.network,
    clientId: `http:${clientArgs.id}`,
    serverId: SERVER_HTTP,
    createId: ctx.nextId,
    scheduler: ctx.scheduler,
    onSyncResponseDelivered: async () => {
      await fireCrashIfArmed(
        ctx,
        clientArgs.id,
        'afterNextSyncResponseDelivered'
      );
    },
  });
}

function harnessDomainFields(ctx: BootedHarnessKernel) {
  return {
    ...definedOrAbsent('createPushChannels', ctx.domain.createPushChannels),
    ...definedOrAbsent('topicMap', ctx.domain.topicMap),
    ...definedOrAbsent('defaultEntryChannel', ctx.domain.defaultEntryChannel),
  };
}

function harnessAuthControl(ctx: BootedHarnessKernel, deviceId: string) {
  return {
    getStatus: () => ctx.authStatusByDevice.get(deviceId) ?? 'valid',
    refreshExpired: () => {
      if (ctx.authStatusByDevice.get(deviceId) === 'expired') {
        ctx.authStatusByDevice.set(deviceId, 'valid');
      }
    },
  };
}

function harnessClientBuildArgs(
  ctx: BootedHarnessKernel,
  clientArgs: AddClientArgs,
  ids: { readonly actorId: string; readonly deviceId: string }
) {
  const clientRng = ctx.rng.fork(`client:${clientArgs.id}`);
  const http = createClientHttp(ctx, clientArgs);
  return {
    id: clientArgs.id,
    actorId: ids.actorId,
    deviceId: ids.deviceId,
    now: () => ctx.nowFor(clientArgs.id),
    random: () => clientRng.random(),
    timers: ctx.timers,
    createId: ctx.nextId,
    http,
    server: ctx.server,
    auth: {
      actorId: ids.actorId,
      deviceId: ids.deviceId,
      accountId: `acct:${ids.actorId}`,
      isAnon: false,
    },
    ...createPubSubFactory(ctx, `pubsub:${clientArgs.id}`),
    rowImageFanout: ctx.clientOpts.rowImageFanout !== false,
    bufferOutboundLive: ctx.clientOpts.bufferOutboundLive === true,
    tableRegistry: clientArgs.localSchema ?? ctx.domain.localSchema,
    mutationRegistry:
      clientArgs.mutationRegistry ?? ctx.domain.mutationRegistry,
    queryRegistry: clientArgs.queryRegistry ?? ctx.domain.queryRegistry,
    sessionQuery: clientArgs.sessionQuery ?? ctx.domain.sessionQuery,
    ...harnessDomainFields(ctx),
    faults: ctx.faults,
    ...definedOrAbsent('schemaEpoch', clientArgs.schemaEpoch),
    ...definedOrAbsent('existingDb', clientArgs.existingDb),
    authControl: harnessAuthControl(ctx, ids.deviceId),
    storagePressure: ctx.storagePressure,
    durableCrashPoints: ctx.durableCrashPoints,
  };
}

export async function addClientImpl(
  ctx: BootedHarnessKernel,
  clientArgs: AddClientArgs
): Promise<HarnessClient> {
  if (ctx.clients.has(clientArgs.id)) {
    throw new Error(
      `SyncHarnessRuntime: client ${clientArgs.id} already exists`
    );
  }
  const args = withSharedDbSticky(ctx, clientArgs);
  const ids = registerClientMeta(ctx, args);
  const crashesBefore = ctx.durableCrashPoints.crashes().length;
  const handle = await buildHarnessClient(
    harnessClientBuildArgs(ctx, args, ids)
  );
  if (
    ctx.durableCrashPoints
      .crashes()
      .slice(crashesBefore)
      .some((crash) => crash.clientId === clientArgs.id)
  ) {
    void handle.dispose({ keepDb: true }).catch(() => undefined);
    throw new HarnessProcessDied(clientArgs.id);
  }
  const wrapped = wireMutateCrashArm(ctx, handle);
  ctx.clients.set(clientArgs.id, wrapped);
  await waitForSessionSync(ctx.scheduler, wrapped, clientArgs.id);
  return wrapped;
}
