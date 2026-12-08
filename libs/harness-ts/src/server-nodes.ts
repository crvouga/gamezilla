import {
  type CreateServerArgs,
  createServer,
} from '@libs/app-root-server-ts/create-server';
import { createServerHosts } from '@libs/app-root-server-ts/server-hosts';
import type { RoomNamespace } from '@libs/app-root-shared-ts/env';
import { serveFetch } from '@libs/app-root-shared-ts/serve-fetch';
import type { ServerEnv } from '@libs/app-root-shared-ts/server-env';
import { composeSubServers } from '@libs/sub-shared-ts/compose-server';
import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import { createScopedHttpClient } from '@pkgs/http-client-shared-ts/scoped-http-client';
import type { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { syncOutboxSubscriptions } from '@pkgs/outbox-shared-ts/subscriptions';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { MutationAuthorize } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { HarnessComposition } from './composition';
import { serializeFetch } from './fetch';
import { nextHarnessNodeId, normalizeHarnessNodeId } from './node-name';

export const HARNESS_PRIMARY_SERVER_ID = 'server-a';

export const HARNESS_ROOM_HOST_ID = 'room-host';

export type Server = Awaited<ReturnType<typeof createServer>>;

export type HarnessServerNode = {
  readonly id: string;
  readonly env: ServerEnv;
  readonly app: Server;
  readonly outboxConsumers: OutboxConsumerRegistry;
  readonly authorizeMutation: MutationAuthorize;
  readonly fetch: ServerHttp;
  readonly drain: () => Promise<void>;
};

export type HarnessServerNodes = {
  setRoomNamespace(namespace: RoomNamespace | undefined): void;
  setPubSubNamespace(namespace: RoomNamespace | undefined): void;
  ensureEnv(id: string): Promise<ServerEnv>;
  spawn(id?: string): Promise<HarnessServerNode>;
  drop(id: string): Promise<void>;
  get(id: string): HarnessServerNode | undefined;
  ids(): readonly string[];
  backends(): readonly { readonly id: string; readonly fetch: ServerHttp }[];
  nextId(): string;
  drainAll(): Promise<void>;
  stopAll(): void;
};

function nextServerId(taken: ReadonlySet<string>): string {
  return nextHarnessNodeId('server', taken);
}

async function openHarnessServer(args: {
  clientConfigOwner: NonNullable<CreateServerArgs['clientConfigOwner']>;
  env: ServerEnv;
  composition: HarnessComposition;
  rooms: RoomServicePort;
}) {
  const http = createScopedHttpClient({ fetch: args.env.fetch });
  const env = { ...args.env, fetch: http.fetch };
  const hosts = createServerHosts();
  const subServers = composeSubServers(
    args.composition.servers({
      billing: env.billing,
      rooms: args.rooms,
      externalReads: hosts.externalReads.current,
    })
  );
  const app = await http.run(() =>
    createServer(env, {
      clientConfigOwner: args.clientConfigOwner,
      rooms: args.rooms,
      hosts,
      app: args.composition.app,
      servers: subServers,
    })
  );
  return { http, env, subServers, app };
}

type WorkerBindings = {
  room?: RoomNamespace | undefined;
  pubsub?: RoomNamespace | undefined;
};

function instanceIdFor(id: string | undefined, taken: Iterable<string>) {
  return id === undefined || id.trim() === ''
    ? nextServerId(new Set(taken))
    : normalizeHarnessNodeId(id, 'server');
}

function createServerNodeFetch(args: {
  app: Server;
  bindings: Readonly<WorkerBindings>;
  disposed: () => boolean;
  instanceId: string;
  http: ReturnType<typeof createScopedHttpClient>;
}) {
  const raw = serveFetch((request) => {
    const { room, pubsub } = args.bindings;
    const bindings = {
      ...(room === undefined ? {} : { ROOM: room }),
      ...(pubsub === undefined ? {} : { PUBSUB_HUB: pubsub }),
    };
    return args.app.fetch(
      request,
      Object.keys(bindings).length === 0 ? undefined : bindings
    );
  });
  return serializeFetch(async (input, init) => {
    if (args.disposed())
      throw new Error(`createHarness: server '${args.instanceId}' disposed`);
    return args.http.run(() => raw(input, init));
  });
}

export type HarnessServerNodesArgs = {
  readonly clientConfigOwner: NonNullable<
    CreateServerArgs['clientConfigOwner']
  >;
  readonly composition: HarnessComposition;
  readonly rooms: RoomServicePort;
  readonly buildEnv: (id: string) => Promise<ServerEnv>;
  readonly serverSql: SqlClient;
  readonly disposed: () => boolean;
};

type ServerNodeState = {
  readonly args: HarnessServerNodesArgs;
  readonly envs: Map<string, ServerEnv>;
  readonly nodes: Map<string, HarnessServerNode>;
  readonly order: string[];
  readonly bindings: WorkerBindings;
};

export function createHarnessServerNodes(
  args: HarnessServerNodesArgs
): HarnessServerNodes {
  const state: ServerNodeState = {
    args,
    envs: new Map<string, ServerEnv>(),
    nodes: new Map<string, HarnessServerNode>(),
    order: [],
    bindings: {},
  };
  return {
    setRoomNamespace: (namespace) => {
      state.bindings.room = namespace;
    },
    setPubSubNamespace: (namespace) => {
      state.bindings.pubsub = namespace;
    },
    ensureEnv: (id) => ensureServerEnv(state, id),
    spawn: (id) => spawnServerNode(state, id),
    drop: (id) => dropServerNode(state, id),
    get: (id) => state.nodes.get(id),
    ids: () => [...state.order],
    backends: () =>
      state.order
        .map((id) => state.nodes.get(id))
        .filter((node): node is HarnessServerNode => node !== undefined)
        .map((node) => ({ id: node.id, fetch: node.fetch })),
    nextId: () => nextServerId(new Set(state.nodes.keys())),
    async drainAll() {
      for (const node of [...state.nodes.values()]) await node.drain();
    },
    stopAll() {
      state.nodes.clear();
      state.order.length = 0;
      state.envs.clear();
    },
  };
}

async function ensureServerEnv(
  state: ServerNodeState,
  id: string
): Promise<ServerEnv> {
  const cached = state.envs.get(id);
  if (cached !== undefined) return cached;
  const env = await state.args.buildEnv(id);
  state.envs.set(id, env);
  return env;
}

async function spawnServerNode(
  state: ServerNodeState,
  id: string | undefined
): Promise<HarnessServerNode> {
  const { args, nodes, order, bindings } = state;
  const instanceId = instanceIdFor(id, nodes.keys());
  const existing = nodes.get(instanceId);
  if (existing !== undefined) return existing;
  if (args.disposed()) {
    throw new Error('createHarness: server disposed');
  }
  const { http, env, subServers, app } = await openHarnessServer({
    clientConfigOwner: args.clientConfigOwner,
    env: await ensureServerEnv(state, instanceId),
    composition: args.composition,
    rooms: args.rooms,
  });
  await syncOutboxSubscriptions(args.serverSql, {
    clock: env.clock,
    registry: subServers.outboxConsumers,
  });
  const serialized = createServerNodeFetch({
    app,
    bindings,
    disposed: args.disposed,
    instanceId,
    http,
  });
  const node: HarnessServerNode = {
    id: instanceId,
    env,
    app,
    outboxConsumers: subServers.outboxConsumers,
    authorizeMutation: subServers.authorizeMutation,
    fetch: serialized.fetch,
    drain: serialized.drain,
  };
  nodes.set(instanceId, node);
  order.push(instanceId);
  return node;
}

async function dropServerNode(
  state: ServerNodeState,
  id: string
): Promise<void> {
  const node = state.nodes.get(id);
  if (node === undefined) return;
  state.nodes.delete(id);
  const at = state.order.indexOf(id);
  if (at >= 0) state.order.splice(at, 1);
  await node.drain();
}
