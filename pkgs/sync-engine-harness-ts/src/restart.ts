import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';

import type { LocalDomainSchema } from '@pkgs/sync-engine-client-ts/local-schema-migrate';
import type { MutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import { resolveAuthForDevice } from './boot-parts';
import type { HarnessClient } from './client';
import { HARNESS_SERVER_NODE_ID } from './clock-skew';
import { bindHarnessHttpLoadBalancer } from './http-bridge';
import { isDbOpen } from './invariants';
import type { RestartClientOpts } from './lifecycle';
import { crashClientImpl, fireCrashIfArmed } from './lifecycle';
import { addClientImpl } from './ops-add-client';
import type { OpenHarnessServerClusterArgs } from './server-cluster';
import { openHarnessServerCluster } from './server-cluster';
import { SERVER_HTTP } from './traffic';
import type { AddClientArgs, BootedHarnessKernel, ClientMeta } from './types';

export type RestartServerOpts = {
  readonly preserveDb?: boolean;
  readonly checkpointFloor?: bigint;
  readonly localSchema?: LocalDomainSchema;
  readonly mutationRegistry?: MutationRegistry;
  readonly queryRegistry?: QueryRegistry;
};

type StickySchemaArgs = Pick<
  AddClientArgs,
  | 'localSchema'
  | 'mutationRegistry'
  | 'queryRegistry'
  | 'sessionQuery'
  | 'schemaEpoch'
>;

type DbBundle = NonNullable<ClientMeta['lastDbBundle']>;

type ServerDb = BootedHarnessKernel['server']['db'];

type ResolvedDomain = Pick<
  BootedHarnessKernel['domain'],
  'localSchema' | 'mutationRegistry' | 'queryRegistry'
>;

function resolveStickySchemaArgs(
  meta: ClientMeta,
  opts: RestartClientOpts | undefined,
  preserve: boolean
): StickySchemaArgs {
  const pick = <T>(next: T | undefined, sticky: T | undefined): T | undefined =>
    next ?? (preserve ? sticky : undefined);
  const localSchema = pick(opts?.localSchema, meta.lastLocalSchema);
  const mutationRegistry = pick(
    opts?.mutationRegistry,
    meta.lastMutationRegistry
  );
  const queryRegistry = pick(opts?.queryRegistry, meta.lastQueryRegistry);
  const sessionQuery = opts?.sessionQuery ?? meta.lastSessionQuery;
  const schemaEpoch = pick(opts?.schemaEpoch, meta.lastSchemaEpoch);
  return {
    ...(localSchema !== undefined ? { localSchema } : {}),
    ...(mutationRegistry !== undefined ? { mutationRegistry } : {}),
    ...(queryRegistry !== undefined ? { queryRegistry } : {}),
    ...(sessionQuery !== undefined ? { sessionQuery } : {}),
    ...(schemaEpoch !== undefined ? { schemaEpoch } : {}),
  };
}

function finalizeRestartMeta(
  live: ClientMeta | undefined,
  handle: HarnessClient,
  opts: RestartClientOpts | undefined,
  preserve: boolean
): void {
  if (live === undefined) return;
  if (preserve) {
    live.lastDbBundle = handle.dbBundle;
    return;
  }
  if (opts?.localSchema === undefined) delete live.lastLocalSchema;
  if (opts?.mutationRegistry === undefined) delete live.lastMutationRegistry;
  if (opts?.queryRegistry === undefined) delete live.lastQueryRegistry;
  if (opts?.schemaEpoch === undefined) delete live.lastSchemaEpoch;
}

type RestartDb = {
  readonly existingDb: DbBundle | undefined;
  readonly preserve: boolean;
};

async function resolveRestartDb(
  meta: ClientMeta,
  existing: HarnessClient | undefined,
  preserve: boolean
): Promise<RestartDb> {
  if (preserve && existing?.dbBundle !== undefined) {
    meta.lastDbBundle = existing.dbBundle;
  }
  const candidate = preserve
    ? (existing?.dbBundle ?? meta.lastDbBundle)
    : undefined;
  if (candidate === undefined) return { existingDb: undefined, preserve };
  if (await isDbOpen(candidate.serial)) {
    return { existingDb: candidate, preserve };
  }
  delete meta.lastDbBundle;
  return { existingDb: undefined, preserve: false };
}

function restartClientArgs(
  meta: ClientMeta,
  existingDb: DbBundle | undefined,
  opts: RestartClientOpts | undefined,
  preserve: boolean
): AddClientArgs {
  return {
    id: meta.id,
    actorId: meta.actorId,
    ...(existingDb !== undefined ? { existingDb } : {}),
    ...resolveStickySchemaArgs(meta, opts, preserve),
  };
}

export async function restartClientImpl(
  k: BootedHarnessKernel,
  id: string,
  opts?: RestartClientOpts
): Promise<HarnessClient> {
  const meta = k.metas.get(id);
  if (meta === undefined) throw new Error(`unknown client meta ${id}`);
  const { existingDb, preserve } = await resolveRestartDb(
    meta,
    k.clients.get(id),
    opts?.preserveLocalDb === true
  );
  if (k.clients.has(id)) {
    await crashClientImpl(k, id, { keepDb: preserve });
  }
  if (k.failNextOpenClients.has(id)) {
    k.failNextOpenClients.delete(id);
    throw new Error('harness: fail next open');
  }
  k.storagePressure.clear(id);
  k.authStatusByDevice.set(meta.deviceId, 'valid');
  const args = restartClientArgs(meta, existingDb, opts, preserve);
  const handle = await addClientImpl(k, args);
  finalizeRestartMeta(k.metas.get(id), handle, opts, preserve);
  return handle;
}

function restartCheckpointFloor(
  k: BootedHarnessKernel,
  opts: RestartServerOpts | undefined
): bigint {
  const prevHw = k.server.checkpointHighWater();
  const explicit = opts?.checkpointFloor ?? 0n;
  return explicit > prevHw ? explicit : prevHw;
}

function resolveRestartDomain(
  k: BootedHarnessKernel,
  opts: RestartServerOpts | undefined
): ResolvedDomain {
  return {
    localSchema: opts?.localSchema ?? k.domain.localSchema,
    mutationRegistry: opts?.mutationRegistry ?? k.domain.mutationRegistry,
    queryRegistry: opts?.queryRegistry ?? k.domain.queryRegistry,
  };
}

async function reconcileRestartedSchema(
  k: BootedHarnessKernel,
  existingDb: ServerDb | undefined,
  localSchema: LocalDomainSchema | undefined,
  domain: ResolvedDomain
): Promise<void> {
  if (existingDb === undefined || localSchema === undefined) return;
  await reconcileSqliteSchema(existingDb, localSchema.domainSchema);
  Object.assign(k, { domain: { ...k.domain, ...domain } });
}

function serverClusterArgs(
  k: BootedHarnessKernel,
  domain: ResolvedDomain,
  existingDb: ServerDb | undefined,
  checkpointFloor: bigint
): OpenHarnessServerClusterArgs {
  return {
    now: () => k.nowFor(HARNESS_SERVER_NODE_ID),
    createId: k.nextId,
    pubsub: k.serverPub,
    resolveAuth: (clientId) => resolveAuthForDevice(k.authByDevice, clientId),
    rowImageFanout: k.clientOpts.rowImageFanout !== false,
    localSchema: domain.localSchema,
    mutationRegistry: domain.mutationRegistry,
    queryRegistry: domain.queryRegistry,
    faults: k.faults,
    ...(k.domain.topicMap !== undefined ? { topicMap: k.domain.topicMap } : {}),
    ...(existingDb !== undefined
      ? { existingDb, onDisposeDb: () => Promise.resolve() }
      : {}),
    ...(checkpointFloor > 0n ? { checkpointFloor } : {}),
  };
}

function bindRestartedServerHttp(k: BootedHarnessKernel): () => void {
  return bindHarnessHttpLoadBalancer({
    network: k.network,
    balancerId: SERVER_HTTP,
    nodes: k.serverNodes.map((node) => ({
      id: node.endpointId,
      handlers: node.server.handlers,
    })),
    faults: k.faults,
    onMutationsAccepted: async (clientNodeId) => {
      await fireCrashIfArmed(k, clientNodeId, 'afterNextMutationsPostAccepted');
    },
  });
}

export async function restartServerImpl(
  k: BootedHarnessKernel,
  opts?: RestartServerOpts
): Promise<void> {
  k.unbindHttp();
  const preserve = opts?.preserveDb !== false;
  const existingDb = preserve ? k.server.db : undefined;
  const checkpointFloor = restartCheckpointFloor(k, opts);
  if (!preserve) {
    await k.server.dispose();
  }

  const domain = resolveRestartDomain(k, opts);
  await reconcileRestartedSchema(k, existingDb, opts?.localSchema, domain);

  const serverNodes = await openHarnessServerCluster(
    serverClusterArgs(k, domain, existingDb, checkpointFloor)
  );
  const primary = serverNodes[0];
  if (primary === undefined) {
    throw new Error('restartServerImpl: server cluster opened no nodes');
  }
  k.serverNodes = serverNodes;
  k.server = primary.server;
  k.unbindHttp = bindRestartedServerHttp(k);
}
