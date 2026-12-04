import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { InMemoryClientStorage } from '@pkgs/room-adapter-memory-shared-ts/client-storage';
import { LoopbackRoomTransport } from '@pkgs/room-adapter-memory-shared-ts/loopback-transport';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import { createTimerScheduleStack } from '@pkgs/room-root-shared-ts/timer-schedule-stack';
import type {
  RoomCommandPayload,
  RoomError,
  RoomEvent,
  RoomModule,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { scheduledCommandSink, scheduledDispatchSink } from './command-views';

export type LoopbackRoomSystem<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
> = {
  server: RoomServer<S, C, E, string>;
  room: RoomClient<S, C, E, string>;
  transport: LoopbackRoomTransport;
};

export type OpenLoopbackRoomArgs<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
> = {
  topic: string;
  module: RoomModule<S, C, E, string>;
  clock: Clock;
  timers: Timers;
  createId: CreateId;
  identity?: string;
  clientId?: string;
  connectionId?: string;
  server?: RoomServer<S, C, E, string>;
  onError?: (err: RoomError | Error) => void;
};

async function resolveLoopbackServer<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(args: OpenLoopbackRoomArgs<S, C, E>): Promise<RoomServer<S, C, E, string>> {
  if (args.server !== undefined) return args.server;
  const schedule = createTimerScheduleStack({
    clock: args.clock,
    timers: args.timers,
    createId: args.createId,
    topic: args.topic,
  });
  const server = new RoomServer<S, C, E, string>({
    topic: args.topic,
    module: args.module,
    storage: new InMemoryRoomStorage(),
    clock: args.clock,
    timers: args.timers,
    effectHandlers: [schedule.handler],
  });
  const sink = scheduledCommandSink(server);
  schedule.bindInject((cmd) => sink.injectCommand(cmd));
  await server.hydrateFromStorage();
  return server;
}

async function openLoopbackClientRoom<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(
  args: OpenLoopbackRoomArgs<S, C, E>,
  identity: string,
  transport: LoopbackRoomTransport
): Promise<RoomClient<S, C, E, string>> {
  const clientSchedule = createTimerScheduleStack({
    clock: args.clock,
    timers: args.timers,
    createId: args.createId,
    topic: args.topic,
  });
  const room = await RoomClient.open<S, C, E, string>({
    topic: args.topic,
    module: args.module,
    storage: new InMemoryClientStorage(),
    transport,
    identity,
    clock: args.clock,
    timers: args.timers,
    createId: args.createId,
    effectHandlers: [clientSchedule.handler],
    ...(args.onError !== undefined ? { onError: args.onError } : {}),
  });
  const sink = scheduledDispatchSink(room);
  clientSchedule.bindInject((cmd) => {
    sink.dispatch(cmd.payload);
  });
  return room;
}

export async function openLoopbackRoom<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(args: OpenLoopbackRoomArgs<S, C, E>): Promise<LoopbackRoomSystem<S, C, E>> {
  const server = await resolveLoopbackServer(args);
  const connectionId = args.connectionId ?? `loopback-${args.createId()}`;
  const identity = args.identity ?? 'test-user';
  const clientId = args.clientId ?? connectionId;

  const transport = new LoopbackRoomTransport({
    server,
    connectionId,
    identity,
    clientId,
  });
  const room = await openLoopbackClientRoom(args, identity, transport);
  return { server, room, transport };
}
