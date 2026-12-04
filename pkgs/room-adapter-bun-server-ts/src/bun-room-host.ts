import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import { handleRoomService } from '@pkgs/room-root-server-ts/handle-room-service';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import { exceedsClientFrameLimit } from '@pkgs/room-root-shared-ts/bounds';
import type { RoomServerConfig } from '@pkgs/room-root-shared-ts/room-server-types';
import {
  isReservedRoomIdentity,
  ROOM_SERVICE_IDENTITY,
} from '@pkgs/room-root-shared-ts/service-identity';
import { createTimerScheduleStack } from '@pkgs/room-root-shared-ts/timer-schedule-stack';
import type {
  RoomActor,
  RoomCommandPayload,
  RoomEvent,
  RoomModule,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

export type BunRoomSocketData = {
  readonly topic: string;
  readonly moduleName: string;
  readonly connId: string;
  readonly actor: RoomActor;
  readonly grants: readonly string[];
};

type AnyModule = RoomModule<RoomState, RoomCommandPayload, RoomEvent, string>;
type AnyServer = RoomServer<RoomState, RoomCommandPayload, RoomEvent, string>;

export type BunRoomHostDeps = {
  readonly modules: readonly AnyModule[];
  readonly clock: Clock;
  readonly timers: Timers;
  readonly createId: CreateId;
  readonly enqueueWake: (topic: string, work: () => Promise<void>) => void;
  readonly authorize?: RoomServerConfig<
    RoomState,
    RoomCommandPayload,
    RoomEvent,
    string
  >['authorize'];
};

export type BunRoomHost = {
  accept(args: {
    readonly topic: string;
    readonly moduleName: string;
    readonly actorId: string;
    readonly clientId: string;
    readonly grants?: readonly string[];
  }): BunRoomSocketData | null;
  open(
    data: BunRoomSocketData,
    send: (raw: string) => void,
    close: () => void
  ): Promise<void>;
  message(data: BunRoomSocketData, raw: string): Promise<void>;
  close(data: BunRoomSocketData): void;
  service(
    topic: string,
    moduleName: string,
    request: Request
  ): Promise<Response>;
  listTopics(): readonly string[];
  dispose(): void;
};

type Entry = {
  readonly server: AnyServer;
  readonly ready: Promise<void>;
  readonly disposeSchedule: () => void;
};

function entryKey(topic: string, moduleName: string): string {
  return `${moduleName}|${topic}`;
}

function createEntry(
  deps: BunRoomHostDeps,
  topic: string,
  module: AnyModule
): Entry {
  const schedule = createTimerScheduleStack({
    clock: deps.clock,
    timers: deps.timers,
    createId: deps.createId,
    topic,
    enqueueWake: (work) => deps.enqueueWake(topic, work),
  });
  const server: AnyServer = new RoomServer({
    topic,
    module,
    storage: new InMemoryRoomStorage(),
    clock: deps.clock,
    timers: deps.timers,
    onError: (error) => deps.enqueueWake(topic, () => Promise.reject(error)),
    ...(deps.authorize === undefined ? {} : { authorize: deps.authorize }),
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
    ready: server.hydrateFromStorage(),
    disposeSchedule: schedule.dispose,
  };
}

type HostedSocket = { data: BunRoomSocketData; close: () => void };

function createService(
  entryFor: (topic: string, moduleName: string) => Entry | null,
  sockets: Map<string, HostedSocket>
): BunRoomHost['service'] {
  return async (topic, moduleName, request) => {
    const entry = entryFor(topic, moduleName);
    if (entry === null || topic.length === 0)
      return new Response(null, { status: 400 });
    await entry.ready;
    return handleRoomService(request, entry.server, {
      identity: ROOM_SERVICE_IDENTITY,
      disconnect: (identity) => {
        for (const [id, socket] of sockets) {
          if (
            socket.data.topic !== topic ||
            socket.data.moduleName !== moduleName
          )
            continue;
          if (identity !== null && socket.data.actor.id !== identity) continue;
          sockets.delete(id);
          socket.close();
        }
      },
    });
  };
}

async function routeSocketMessage(
  entry: Entry | null,
  sockets: ReadonlyMap<string, HostedSocket>,
  data: BunRoomSocketData,
  raw: string
): Promise<void> {
  if (entry === null) return;
  if (exceedsClientFrameLimit(raw)) {
    sockets.get(data.connId)?.close();
    return;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return;
  }
  await entry.server.handleClientMessage(data.connId, data.actor.id, parsed);
}

function createEntryFor(
  deps: BunRoomHostDeps,
  modules: ReadonlyMap<string, AnyModule>,
  entries: Map<string, Entry>
): (topic: string, moduleName: string) => Entry | null {
  return (topic, moduleName) => {
    const module = modules.get(moduleName);
    if (module === undefined) return null;
    const key = entryKey(topic, moduleName);
    const existing = entries.get(key);
    if (existing !== undefined) return existing;
    const created = createEntry(deps, topic, module);
    entries.set(key, created);
    return created;
  };
}

function acceptSocket(
  deps: BunRoomHostDeps,
  modules: ReadonlyMap<string, AnyModule>,
  args: {
    readonly topic: string;
    readonly moduleName: string;
    readonly actorId: string;
    readonly clientId: string;
    readonly grants?: readonly string[];
  }
): BunRoomSocketData | null {
  if (args.topic.length === 0) return null;
  if (!modules.has(args.moduleName)) return null;
  if (isReservedRoomIdentity(args.actorId)) return null;
  return {
    topic: args.topic,
    moduleName: args.moduleName,
    connId: deps.createId(),
    actor: { id: args.actorId, clientId: args.clientId },
    grants: args.grants ?? [],
  };
}

async function openSocket(
  hostState: {
    readonly entryFor: (topic: string, moduleName: string) => Entry | null;
    readonly sockets: Map<string, HostedSocket>;
  },
  data: BunRoomSocketData,
  send: (raw: string) => void,
  close: () => void
): Promise<void> {
  const { entryFor, sockets } = hostState;
  sockets.set(data.connId, { data, close });
  const entry = entryFor(data.topic, data.moduleName);
  if (entry === null) return;
  await entry.ready;
  if (!sockets.has(data.connId)) return;
  for (const stale of entry.server.connectionIdsForActor(
    data.actor.id,
    data.actor.clientId
  )) {
    entry.server.unregisterConnection(stale);
  }
  entry.server.registerConnection(
    data.connId,
    (payload) => send(JSON.stringify(payload)),
    data.actor,
    { grants: data.grants }
  );
}

function closeSocket(
  entries: ReadonlyMap<string, Entry>,
  sockets: Map<string, HostedSocket>,
  data: BunRoomSocketData
): void {
  sockets.delete(data.connId);
  const entry = entries.get(entryKey(data.topic, data.moduleName));
  if (entry === undefined) return;
  if (entry.server.hasConnection(data.connId)) {
    entry.server.unregisterConnection(data.connId);
  }
}

function disposeHost(
  entries: Map<string, Entry>,
  sockets: Map<string, HostedSocket>
): void {
  for (const entry of entries.values()) {
    entry.server.dispose();
    entry.disposeSchedule();
  }
  entries.clear();
  for (const socket of sockets.values()) socket.close();
  sockets.clear();
}

export function createBunRoomHost(deps: BunRoomHostDeps): BunRoomHost {
  const modules = new Map<string, AnyModule>(
    deps.modules.map((module) => [module.name, module])
  );
  const entries = new Map<string, Entry>();
  const sockets = new Map<string, HostedSocket>();
  const entryFor = createEntryFor(deps, modules, entries);

  return {
    accept: (args) => acceptSocket(deps, modules, args),
    open: (data, send, close) =>
      openSocket({ entryFor, sockets }, data, send, close),
    message: (data, raw) =>
      routeSocketMessage(
        entryFor(data.topic, data.moduleName),
        sockets,
        data,
        raw
      ),
    close: (data) => closeSocket(entries, sockets, data),
    service: createService(entryFor, sockets),
    listTopics: () => [...entries.keys()],
    dispose: () => disposeHost(entries, sockets),
  };
}
