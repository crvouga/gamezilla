import type {
  HarnessRoomGateway,
  HarnessRoomNode,
} from '@libs/harness-ts/composition';
import {
  matchRoomAdmits,
  spaceRoomAdmits,
} from '@libs/permissions-shared-ts/space-roles';
import type { CreateRoomTransport } from '@libs/spaces-client-ts/room-transport-factory';
import type { GameDefinition } from '@libs/spaces-shared-ts/game';
import { composeRoomModules } from '@libs/spaces-shared-ts/load-game-plugins';
import { createSpaceRoomAuthorizer } from '@libs/spaces-shared-ts/space-room-authorize';
import type { EnvTime } from '@libs/sub-shared-ts/sync';
import type { Message } from '@pkgs/message-shared-ts/message';
import {
  type LoopbackRoomHost,
  LoopbackRoomTransport,
} from '@pkgs/room-adapter-memory-shared-ts/loopback-transport';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import { ROOM_SCHEDULER_IDENTITY } from '@pkgs/room-root-shared-ts/builtin';
import { ROOM_SERVICE_IDENTITY } from '@pkgs/room-root-shared-ts/service-identity';
import { createTimerScheduleStack } from '@pkgs/room-root-shared-ts/timer-schedule-stack';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import type { RoomModule, RoomState } from '@pkgs/room-root-shared-ts/types';

type SpaceModule = RoomModule<RoomState, Message, Message, string>;
type RoomModules = ReturnType<typeof composeRoomModules>;
type TransportArgs = Parameters<CreateRoomTransport>[0];

type TopicEntry = {
  readonly server: RoomServer<RoomState, Message, Message, string>;
  readonly storage: InMemoryRoomStorage;
  readonly disposeSchedule: () => void;
  readonly ready: Promise<void>;
  readonly connections: Map<
    string,
    { readonly identity: string; readonly close: () => void }
  >;
};

export type RoomServerApp = HarnessRoomNode & {
  readonly env: EnvTime;
  readonly createTransport: CreateRoomTransport;
  readonly dispatchScheduled: (
    topic: string,
    payload: Message
  ) => Promise<void>;
};

type ChangeListeners = {
  readonly subscribe: (listener: () => void) => () => void;
  readonly notify: () => void;
  readonly clear: () => void;
};

type RoomNodeState = {
  readonly env: EnvTime;
  readonly gateway: HarnessRoomGateway;
  readonly topics: Map<string, TopicEntry>;
  readonly getOrCreate: (topic: string) => TopicEntry;
  readonly listeners: ChangeListeners;
  disposed: boolean;
};

function withReadyGate(
  inner: ClientTransport,
  ready: (cancelled: () => boolean) => Promise<void>
): ClientTransport {
  let destroyed = false;
  return {
    get isConnected() {
      return inner.isConnected;
    },
    async connect() {
      try {
        await ready(() => destroyed);
      } catch (cause) {
        if (!destroyed) throw cause;
      }
      if (!destroyed) return inner.connect();
    },
    sendJson(payload) {
      inner.sendJson(payload);
    },
    subscribe(handler) {
      return inner.subscribe(handler);
    },
    onHandlers(h) {
      return inner.onHandlers(h);
    },
    destroy() {
      destroyed = true;
      inner.destroy();
    },
  };
}

function createTopicEntry(
  topic: string,
  env: EnvTime & { readonly readRoom: (topic: string) => Promise<RoomState> },
  module: SpaceModule,
  games: readonly GameDefinition[]
): TopicEntry {
  const storage = new InMemoryRoomStorage();
  const schedule = createTimerScheduleStack({
    clock: env.clock,
    timers: env.timers,
    createId: env.createId,
    topic,
  });
  const server = new RoomServer<RoomState, Message, Message, string>({
    topic,
    module,
    storage,
    readRoom: env.readRoom,
    clock: env.clock,
    authorize: createSpaceRoomAuthorizer(games),
    timers: env.timers,
    effectHandlers: [schedule.handler],
  });
  schedule.bindInject((cmd) =>
    server.injectCommand({
      id: cmd.id,
      payload: cmd.payload,
      identity: cmd.identity,
    })
  );
  return {
    server,
    storage,
    disposeSchedule: () => {
      server.dispose();
      schedule.dispose();
    },
    ready: server.ready,
    connections: new Map(),
  };
}

type TopicRegistry = {
  readonly topics: Map<string, TopicEntry>;
  readonly getOrCreate: (topic: string) => TopicEntry;
};

function createTopicRegistry(args: {
  readonly env: EnvTime;
  readonly games: readonly GameDefinition[];
  readonly modules: RoomModules;
  readonly onCreated: () => void;
}): TopicRegistry {
  const topics = new Map<string, TopicEntry>();
  const getOrCreate = (topic: string): TopicEntry => {
    const existing = topics.get(topic);
    if (existing !== undefined) return existing;
    const module = args.modules.find((item) =>
      topic.startsWith(`${item.name}:`)
    );
    if (module === undefined) throw new Error(`Unknown room topic ${topic}`);
    const entry = createTopicEntry(
      topic,
      {
        ...args.env,
        readRoom: async (sourceTopic) => {
          const source = topics.get(sourceTopic);
          if (source === undefined)
            throw new Error('source room is unavailable');
          await source.ready;
          return source.server.readCommittedState();
        },
      },
      module,
      args.games
    );
    topics.set(topic, entry);
    args.onCreated();
    return entry;
  };
  return { topics, getOrCreate };
}

function createChangeListeners(): ChangeListeners {
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    notify() {
      const failures: unknown[] = [];
      for (const listener of [...listeners]) {
        try {
          listener();
        } catch (cause) {
          failures.push(cause);
        }
      }
      if (failures.length > 0)
        throw new AggregateError(
          failures,
          'a room change listener failed; the remaining listeners were still notified'
        );
    },
    clear() {
      listeners.clear();
    },
  };
}

function closeStaleConnections(
  entry: TopicEntry,
  actor: { readonly id: string; readonly clientId: string }
): void {
  for (const stale of entry.server.connectionIdsForActor(
    actor.id,
    actor.clientId
  )) {
    entry.connections.get(stale)?.close();
    entry.server.detach(stale);
  }
}

function loopbackHostFor(
  entry: TopicEntry,
  grants: () => readonly string[],
  closeTransport: () => void
): LoopbackRoomHost {
  return {
    attach({ id, actor, send }) {
      closeStaleConnections(entry, actor);
      const peer = entry.server.attach({ id, actor, send, grants: grants() });
      entry.connections.set(id, { identity: actor.id, close: closeTransport });
      return {
        receive: peer.receive,
        close: () => {
          entry.connections.delete(id);
          peer.close();
        },
      };
    },
  };
}

function actorOf(args: TransportArgs) {
  return {
    memberId: args.identity,
    deviceId: args.installId,
    accountId: args.identity === args.installId ? null : args.identity,
  };
}

function admissionDenied(
  args: TransportArgs,
  grants: readonly string[]
): boolean {
  return args.module === 'space'
    ? !spaceRoomAdmits(grants)
    : !matchRoomAdmits(grants);
}

function refusalReason(
  args: TransportArgs,
  sessionUnrecognised: boolean
): string {
  if (sessionUnrecognised) return 'session not recognised';
  return args.module === 'space' ? 'not in the space' : 'not in a match space';
}

function buildLoopbackTransport(
  env: EnvTime,
  entry: TopicEntry,
  args: Pick<TransportArgs, 'identity' | 'clientId'>,
  admit: (cancelled: () => boolean) => Promise<readonly string[]>
): ClientTransport {
  const connectionId = env.createId();
  let grants: readonly string[] = [];
  const transport: LoopbackRoomTransport = new LoopbackRoomTransport({
    server: loopbackHostFor(
      entry,
      () => grants,
      () => transport.closeFromServer()
    ),
    connectionId,
    identity: args.identity,
    clientId: args.clientId,
  });
  return withReadyGate(transport, async (cancelled) => {
    await entry.ready;
    if (cancelled()) return;
    grants = await admit(cancelled);
  });
}

async function admitLoopbackTransport(
  gateway: HarnessRoomGateway,
  args: TransportArgs,
  cancelled: () => boolean
): Promise<readonly string[]> {
  const token = await args.getSessionToken();
  if (cancelled()) return [];
  const resolved =
    gateway.resolveActor === undefined
      ? { ...actorOf(args), sessionUnrecognised: false }
      : await gateway.resolveActor({
          token: token ?? null,
          deviceId: args.installId,
        });
  if (cancelled()) return [];
  const grants = await gateway.roomGrants({
    topic: args.topic,
    actor: resolved,
  });
  if (admissionDenied(args, grants)) {
    throw new Error(refusalReason(args, resolved.sessionUnrecognised));
  }
  if (resolved.memberId !== args.identity) {
    throw new Error('session identity mismatch');
  }
  return grants;
}

function createRoomServices(state: RoomNodeState): RoomServerApp['services'] {
  const { getOrCreate } = state;
  return {
    async setAvailability(topic, available) {
      const entry = getOrCreate(topic);
      await entry.ready;
      await entry.server.setAvailability(available);
    },
    async read(topic) {
      const entry = getOrCreate(topic);
      await entry.ready;
      return entry.server.readCommittedState();
    },
    async send(topic, commandId, payload) {
      const entry = getOrCreate(topic);
      await entry.ready;
      return entry.server.injectServiceCommand({
        id: commandId,
        identity: ROOM_SERVICE_IDENTITY,
        payload,
      });
    },
    async eraseIdentity(topic, identity, replacement) {
      const entry = getOrCreate(topic);
      await entry.ready;
      await entry.server.eraseIdentity({ identity, replacement });
    },
    async disconnect(topic, identity) {
      const entry = getOrCreate(topic);
      await entry.ready;
      entry.server.disconnectActor(identity);
      for (const connection of [...entry.connections.values()]) {
        if (identity === null || connection.identity === identity)
          connection.close();
      }
    },
  };
}

function inspectRoomTopic(state: RoomNodeState, topic: string) {
  const entry = state.topics.get(topic);
  if (entry === undefined) return null;
  return {
    topic,
    committedState: entry.server.getCommittedState(),
    roster: entry.server.getRoster(),
    storage: entry.storage.snapshotTopic(topic),
  };
}

async function replaceRoomTopic(
  state: RoomNodeState,
  topic: string,
  next: Parameters<RoomServerApp['replaceTopic']>[1]
): Promise<void> {
  if (state.disposed) throw new Error('RoomServerApp: disposed');
  const entry = state.getOrCreate(topic);
  await entry.ready;
  entry.storage.replaceTopic(topic, next);
  await entry.server.reload();
  state.listeners.notify();
}

function dropRoomTopic(state: RoomNodeState, topic: string): void {
  const entry = state.topics.get(topic);
  if (entry === undefined) return;
  entry.disposeSchedule();
  state.topics.delete(topic);
  state.listeners.notify();
}

function disposeRoomNode(state: RoomNodeState): void {
  if (state.disposed) return;
  state.disposed = true;
  for (const entry of state.topics.values()) entry.disposeSchedule();
  state.topics.clear();
  state.listeners.clear();
}

function roomTransports(
  state: RoomNodeState
): Pick<HarnessRoomNode, 'createTransport' | 'createAdmittedTransport'> {
  const { env, getOrCreate, gateway } = state;
  return {
    createTransport: (args) => {
      if (state.disposed) throw new Error('RoomServerApp: disposed');
      return buildLoopbackTransport(
        env,
        getOrCreate(args.topic),
        args,
        (cancelled) => admitLoopbackTransport(gateway, args, cancelled)
      );
    },
    createAdmittedTransport: (args) => {
      if (state.disposed) throw new Error('RoomServerApp: disposed');
      return buildLoopbackTransport(env, getOrCreate(args.topic), args, () =>
        Promise.resolve(args.grants)
      );
    },
  };
}

export function createInProcessRoomNode(
  env: EnvTime,
  deps: {
    readonly games: readonly GameDefinition[];
    readonly gateway: HarnessRoomGateway;
  }
): RoomServerApp {
  const { games, gateway } = deps;
  const modules = composeRoomModules(games, () => env.clock.now(), env.random);
  const listeners = createChangeListeners();
  const registry = createTopicRegistry({
    env,
    games,
    modules,
    onCreated: listeners.notify,
  });
  const state: RoomNodeState = {
    env,
    gateway,
    topics: registry.topics,
    getOrCreate: registry.getOrCreate,
    listeners,
    disposed: false,
  };
  return {
    env,
    async dispatchScheduled(topic, payload) {
      const entry = state.getOrCreate(topic);
      await entry.ready;
      await entry.server.injectCommand({
        id: env.createId(),
        identity: ROOM_SCHEDULER_IDENTITY,
        payload,
      });
    },
    services: createRoomServices(state),
    ...roomTransports(state),
    listTopics: () => [...state.topics.keys()],
    inspect: (topic) => inspectRoomTopic(state, topic),
    exportTopic(topic) {
      const entry = state.topics.get(topic);
      if (entry === undefined) return null;
      return entry.storage.exportTopic(topic);
    },
    replaceTopic: (topic, next) => replaceRoomTopic(state, topic, next),
    dropTopic: (topic) => dropRoomTopic(state, topic),
    subscribe: (listener) => state.listeners.subscribe(listener),
    dispose: () => disposeRoomNode(state),
  };
}
