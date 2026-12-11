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
import { encodeServerFrame } from '@pkgs/room-root-shared-ts/wire';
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

export type BunRoomCloseFn = (code?: number, reason?: string) => void;

export type BunRoomAdmitResult =
  | { readonly ok: true; readonly data: BunRoomSocketData }
  | { readonly ok: false; readonly status: 400 | 403; readonly error: string };

export type BunRoomHost = {
  accept(args: {
    readonly topic: string;
    readonly moduleName: string;
    readonly actorId: string;
    readonly clientId: string;
    readonly grants?: readonly string[];
  }): BunRoomSocketData | null;
  admit(args: {
    readonly topic: string;
    readonly moduleName: string;
    readonly actorId: string;
    readonly clientId: string;
    readonly grants?: readonly string[];
  }): BunRoomAdmitResult;
  open(
    data: BunRoomSocketData,
    send: (raw: string) => void,
    close: BunRoomCloseFn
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
  module: AnyModule,
  readRoom: (topic: string) => Promise<RoomState>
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
    readRoom,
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

const WS_CLOSE = {
  invalidFrame: 1003,
  frameTooLarge: 1009,
  sessionTakenOver: 4000,
  accessEnded: 4001,
} as const;

type HostedSocket = { data: BunRoomSocketData; close: BunRoomCloseFn };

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
          socket.close(WS_CLOSE.accessEnded, 'Space access ended');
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
    sockets.get(data.connId)?.close(WS_CLOSE.frameTooLarge, 'frame too large');
    return;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    sockets
      .get(data.connId)
      ?.close(WS_CLOSE.invalidFrame, 'invalid JSON frame');
    return;
  }
  await entry.server.handleClientMessage(data.connId, data.actor.id, parsed);
}

function createEntryFor(
  deps: BunRoomHostDeps,
  modules: ReadonlyMap<string, AnyModule>,
  entries: Map<string, Entry>
): (topic: string, moduleName: string) => Entry | null {
  const entryFor = (topic: string, moduleName: string): Entry | null => {
    const module = modules.get(moduleName);
    if (module === undefined) return null;
    const key = entryKey(topic, moduleName);
    const existing = entries.get(key);
    if (existing !== undefined) return existing;
    const created = createEntry(deps, topic, module, async (sourceTopic) => {
      const source = entries.get(
        entryKey(sourceTopic, sourceTopic.split(':')[0] ?? '')
      );
      if (source === undefined) throw new Error('source room is unavailable');
      await source.ready;
      return source.server.readCommittedState();
    });
    entries.set(key, created);
    return created;
  };
  return entryFor;
}

function admitSocket(
  deps: BunRoomHostDeps,
  modules: ReadonlyMap<string, AnyModule>,
  args: {
    readonly topic: string;
    readonly moduleName: string;
    readonly actorId: string;
    readonly clientId: string;
    readonly grants?: readonly string[];
  }
): BunRoomAdmitResult {
  if (args.topic.length === 0) {
    return { ok: false, status: 400, error: 'missing topic' };
  }
  if (!modules.has(args.moduleName)) {
    return {
      ok: false,
      status: 400,
      error: `unknown module: ${args.moduleName}`,
    };
  }
  if (isReservedRoomIdentity(args.actorId)) {
    return {
      ok: false,
      status: 403,
      error: 'identity is reserved for the room itself',
    };
  }
  return {
    ok: true,
    data: {
      topic: args.topic,
      moduleName: args.moduleName,
      connId: deps.createId(),
      actor: { id: args.actorId, clientId: args.clientId },
      grants: args.grants ?? [],
    },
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
  const admitted = admitSocket(deps, modules, args);
  return admitted.ok ? admitted.data : null;
}

async function openSocket(
  hostState: {
    readonly entryFor: (topic: string, moduleName: string) => Entry | null;
    readonly sockets: Map<string, HostedSocket>;
  },
  data: BunRoomSocketData,
  send: (raw: string) => void,
  close: BunRoomCloseFn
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
    const staleSocket = sockets.get(stale);
    sockets.delete(stale);
    staleSocket?.close(WS_CLOSE.sessionTakenOver, 'session taken over');
    entry.server.unregisterConnection(stale);
  }
  entry.server.registerConnection(
    data.connId,
    (payload) => send(encodeServerFrame(payload)),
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
    admit: (args) => admitSocket(deps, modules, args),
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
