import type {
  LogEntry,
  RoomActor,
  RoomCommandPayload,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createMemo,
  type ParentProps,
  useContext,
} from 'solid-js';
import type { RoomReadable } from './room-signals';
import {
  createRoomDispatch,
  createRoomStatus,
  createRoomLog,
  createRoomRoster,
  createRoomSelector,
} from './room-signals';

export type AnyRoomClient = RoomReadable<
  RoomState,
  RoomCommandPayload,
  RoomEvent
>;

export type RoomClientRegistry = ReadonlyMap<string, AnyRoomClient>;

const EMPTY_REGISTRY: ReadonlyMap<string, AnyRoomClient> = new Map();

const RoomClientsContext = createContext<Accessor<RoomClientRegistry>>(
  () => EMPTY_REGISTRY
);

export type RoomClientsProviderProps = ParentProps<{
  /** Logical room name → open room client. `null` when none are open. */
  readonly rooms: RoomClientRegistry | null;
}>;

/**
 * Supplies named room clients to `useRoomSelector` / `useRoomDispatch`
 * descendants. `rooms` is reactive: swapping the map re-targets every reader.
 */
export function RoomClientsProvider(
  props: RoomClientsProviderProps
): JSX.Element {
  const registry = createMemo<RoomClientRegistry>(
    () => props.rooms ?? EMPTY_REGISTRY
  );
  return (
    <RoomClientsContext value={registry}>{props.children}</RoomClientsContext>
  );
}

function resolveName(roomName: string | Accessor<string>): string {
  return typeof roomName === 'string' ? roomName : roomName();
}

export function useRoomFromRegistry(
  roomName: string | Accessor<string>
): Accessor<AnyRoomClient | null> {
  const registry = useContext(RoomClientsContext);
  return createMemo(() => registry().get(resolveName(roomName)) ?? null);
}

export function useRoomSelector<R>(
  roomName: string | Accessor<string>,
  selector: (state: RoomState) => R
): Accessor<R> {
  return createRoomSelector(useRoomFromRegistry(roomName), selector);
}

export function useRoomDispatch(
  roomName: string | Accessor<string>
): (payload: RoomCommandPayload) => void {
  return createRoomDispatch(useRoomFromRegistry(roomName));
}

export function useNamedRoomLog(
  roomName: string | Accessor<string>
): Accessor<readonly LogEntry[]> {
  return createRoomLog(useRoomFromRegistry(roomName));
}

export function useNamedRoomRoster(
  roomName: string | Accessor<string>
): Accessor<readonly RoomActor[]> {
  return createRoomRoster(useRoomFromRegistry(roomName));
}

export function useRoomStatus(roomName: string | Accessor<string>) {
  return createRoomStatus(useRoomFromRegistry(roomName));
}
