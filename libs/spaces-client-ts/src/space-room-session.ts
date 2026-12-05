import type { SpaceRoomConnectionBootstrap } from '@libs/spaces-shared-ts/space-room-connection-bootstrap';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import { plainDeepEqual } from '@pkgs/room-root-shared-ts/plain-deep-equal';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';
import type { SpaceOpenRoomEntry } from './space-open-rooms-store';

type SpaceRoom = SpaceOpenRoomEntry['room'];
type Session = SpaceRoomConnectionBootstrap;
type Opened = {
  readonly session: Session;
  readonly room: SpaceRoom;
  readonly transport: ClientTransport;
  readonly clientId: string;
};

type SpaceRoomSessionOptions = {
  session: Accessor<Session | null>;
  clientId: Accessor<string>;
  transportFor: (session: Session, clientId: string) => ClientTransport;
  open: (session: Session, transport: ClientTransport) => Promise<SpaceRoom>;
  logger: Pick<Logger, 'error'>;
};

/** Membership owns the room. Moving between the lobby and detail changes only the presence transport. */
export function createSpaceRoomSession(args: SpaceRoomSessionOptions) {
  const identity = createMemo(args.session, { equals: plainDeepEqual });
  const [opened, setOpened] = createSignal<Opened | null>(null);
  createEffect(identity, (session) => {
    if (session === null) return;
    const clientId = untrack(args.clientId);
    const transport = args.transportFor(session, clientId);
    let disposed = false;
    let room: SpaceRoom | undefined;
    void args.open(session, transport).then(
      (result) => {
        if (disposed) {
          result.destroy();
          return;
        }
        room = result;
        setOpened({ session, clientId, transport, room });
      },
      (cause: unknown) => {
        transport.destroy();
        if (!disposed)
          args.logger.error('Could not reopen saved space state', { cause });
      }
    );
    return () => {
      disposed = true;
      setOpened(null);
      if (room) room.destroy();
      else transport.destroy();
    };
  });
  const current = createMemo(() => {
    const value = opened();
    return value?.session === identity() ? value : null;
  });
  createEffect(
    () => ({ current: current(), clientId: args.clientId() }),
    ({ current: value, clientId }) => {
      if (value === null || value.clientId === clientId) return;
      const transport = args.transportFor(value.session, clientId);
      value.room.replaceTransport(transport);
      setOpened({ ...value, clientId, transport });
    }
  );
  return {
    connectedClientId: createMemo(() => current()?.clientId ?? ''),
    room: createMemo(() => current()?.room ?? null),
    transport: createMemo(() => current()?.transport ?? null),
    roomIsCurrent: (room: SpaceRoom) =>
      untrack(() => {
        const value = current();
        return value?.room === room && value.clientId === args.clientId();
      }),
  };
}
