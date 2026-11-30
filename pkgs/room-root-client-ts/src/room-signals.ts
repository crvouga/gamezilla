import type {
  LogEntry,
  RoomActor,
  RoomCommandPayload,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { createSubscriptionSignal } from '@pkgs/solid-context-client-ts/subscription-signal';
import { type Accessor, createMemo } from 'solid-js';
import type { RoomClient } from './room-client';
import { subscribeRoom } from './room-subscription';

export type RoomReadable<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
> = Pick<
  RoomClient<S, C, E, unknown>,
  'getSnapshot' | 'subscribe' | 'getLog' | 'getRoster' | 'dispatch'
>;

const EMPTY_LOG: readonly LogEntry[] = Object.freeze([]);
const EMPTY_ROSTER: readonly RoomActor[] = Object.freeze([]);
export const EMPTY_ROOM_STATE: Readonly<RoomState> = Object.freeze({});

function createRoomRead<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  T,
>(
  room: Accessor<RoomReadable<S, C, E> | null>,
  read: (room: RoomReadable<S, C, E>) => T,
  empty: T
): Accessor<T> {
  const source = createMemo<Accessor<T>>(() => {
    const current = room();
    if (current === null) return () => empty;
    return createSubscriptionSignal({
      getSnapshot: () => read(current),
      subscribe: (listener) => subscribeRoom(current, listener),
    });
  });
  return () => source()();
}

export function createRoomSnapshot<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(room: Accessor<RoomReadable<S, C, E> | null>): Accessor<S> {
  return createRoomRead(
    room,
    (r) => r.getSnapshot(),
    EMPTY_ROOM_STATE as unknown as S
  );
}

export function createRoomSelector<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  R,
>(
  room: Accessor<RoomReadable<S, C, E> | null>,
  selector: (state: S) => R
): Accessor<R> {
  const snapshot = createRoomSnapshot(room);
  return createMemo(() => selector(snapshot()));
}

export function createRoomLog<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(
  room: Accessor<RoomReadable<S, C, E> | null>
): Accessor<readonly LogEntry<E>[]> {
  return createRoomRead(
    room,
    (r) => r.getLog(),
    EMPTY_LOG as readonly LogEntry<E>[]
  );
}

export function createRoomRoster<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(
  room: Accessor<RoomReadable<S, C, E> | null>
): Accessor<readonly RoomActor[]> {
  return createRoomRead(room, (r) => r.getRoster(), EMPTY_ROSTER);
}

export function createRoomDispatch<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(room: Accessor<RoomReadable<S, C, E> | null>): (payload: C) => void {
  return (payload) => {
    room()?.dispatch(payload);
  };
}
