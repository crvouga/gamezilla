import { present } from '@pkgs/assert-root-shared-ts/present';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { LocalDomainSchema } from '@pkgs/sync-engine-client-ts/local-schema-migrate';
import type { MutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import { resolveAuthForDevice } from './boot-parts';
import type { HarnessClient, HarnessClientDbBundle } from './client';
import { HARNESS_SERVER_NODE_ID } from './clock-skew';
import { bindHarnessHttpLoadBalancer } from './http-bridge';
import { isDbOpen } from './invariants';
import type { RestartClientOpts } from './lifecycle';
import { crashClientImpl, fireCrashIfArmed } from './lifecycle';
import { addClientImpl } from './ops-add-client';
import type { HarnessServerNode } from './server-cluster';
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

async function resolveRestartDb(
  meta: ClientMeta,
  existing: HarnessClient | undefined,
  opts: RestartClientOpts | undefined
): Promise<{
  readonly existingDb: HarnessClientDbBundle | undefined;
  readonly preserve: boolean;
}> {
  let preserve = opts?.preserveLocalDb === true;
  if (preserve && existing?.dbBundle !== undefined) {
    meta.lastDbBundle = existing.dbBundle;
  }
  let existingDb = preserve
    ? (existing?.dbBundle ?? meta.lastDbBundle)
    : undefined;
  if (existingDb !== undefined && !(await isDbOpen(existingDb.serial))) {
    existingDb = undefined;
    delete meta.lastDbBundle;
    preserve = false;
  }
  return { existingDb, preserve };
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
    opts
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
  const args: AddClientArgs = {
    id: meta.id,
    actorId: meta.actorId,
    ...(existingDb !== undefined ? { existingDb } : {}),
    ...resolveStickySchemaArgs(meta, opts, preserve),
  };
  const handle = await addClientImpl(k, args);
  finalizeRestartMeta(k.metas.get(id), handle, opts, preserve);
  return handle;
}

function serverCheckpointFloor(
  k: BootedHarnessKernel,
  opts: RestartServerOpts | undefined
): bigint {
  const previousHighWater = k.server.checkpointHighWater();
  const explicit = opts?.checkpointFloor ?? 0n;
  return explicit > previousHighWater ? explicit : previousHighWater;
}

async function adoptRestartDomain(
  k: BootedHarnessKernel,
  opts: RestartServerOpts | undefined,
  existingDb: SqlClient | undefined
): Promise<{
  readonly localSchema: LocalDomainSchema;
  readonly mutationRegistry: MutationRegistry;
  readonly queryRegistry: QueryRegistry;
}> {
  const localSchema = opts?.localSchema ?? k.domain.localSchema;
  const mutationRegistry = opts?.mutationRegistry ?? k.domain.mutationRegistry;
  const queryRegistry = opts?.queryRegistry ?? k.domain.queryRegistry;

  if (existingDb !== undefined && opts?.localSchema !== undefined) {
    await reconcileSqliteSchema(existingDb, opts.localSchema.domainSchema);
    Object.assign(k, {
      domain: {
        ...k.domain,
        localSchema,
        mutationRegistry,
        queryRegistry,
      },
    });
  }
  return { localSchema, mutationRegistry, queryRegistry };
}

function bindServerHttp(
  k: BootedHarnessKernel,
  serverNodes: readonly HarnessServerNode[]
): () => void {
  return bindHarnessHttpLoadBalancer({
    network: k.network,
    balancerId: SERVER_HTTP,
    nodes: serverNodes.map((node) => ({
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
  const checkpointFloor = serverCheckpointFloor(k, opts);
  if (!preserve) {
    await k.server.dispose();
  }

  const domain = await adoptRestartDomain(k, opts, existingDb);

  const serverNodes = await openHarnessServerCluster({
    now: () => k.nowFor(HARNESS_SERVER_NODE_ID),
    createId: k.nextId,
    pubsub: k.serverPub,
    resolveAuth: (clientId) => resolveAuthForDevice(k.authByDevice, clientId),
    rowImageFanout: k.clientOpts.rowImageFanout !== false,
    ...domain,
    faults: k.faults,
    ...(k.domain.topicMap !== undefined ? { topicMap: k.domain.topicMap } : {}),
    ...(existingDb !== undefined
      ? { existingDb, onDisposeDb: () => Promise.resolve() }
      : {}),
    ...(checkpointFloor > 0n ? { checkpointFloor } : {}),
  });
  k.serverNodes = serverNodes;
  k.server = present(serverNodes[0], 'serverNodes[0]').server;
  k.unbindHttp = bindServerHttp(k, serverNodes);
}
