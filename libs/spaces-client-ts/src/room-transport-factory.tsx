import type { RoomTicketPost } from '@libs/spaces-shared-ts/space-room-url';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import type { Random } from '@pkgs/uuid-shared-ts/create-id';
import type { JSX } from '@solidjs/web';
import { createContext, useContext } from 'solid-js';
import { wallSpaceRoomTransport } from './wall-room-transport';

export type CreateRoomTransportArgs = {
  readonly topic: string;
  readonly module: string;
  readonly apiUrl: string;
  readonly identity: string;
  readonly installId: string;
  readonly clientId: string;
  readonly getSessionToken: () => string | null | Promise<string | null>;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly random: Random;
};

export type CreateRoomTransport = (
  args: CreateRoomTransportArgs
) => ClientTransport;

export class WebSocketRoomTransportFactory {
  constructor(
    private readonly clock: Clock,
    private readonly timers: Timers,
    private readonly random: Random,
    private readonly post: RoomTicketPost
  ) {}

  create(
    args: Omit<CreateRoomTransportArgs, 'clock' | 'timers' | 'random'>
  ): ClientTransport {
    return wallSpaceRoomTransport(this.post)({
      ...args,
      clock: this.clock,
      timers: this.timers,
      random: this.random,
    });
  }
}

const Ctx = createContext<CreateRoomTransport | null>(null);

export function RoomTransportFactoryProvider(props: {
  readonly children: JSX.Element;
  readonly createTransport: CreateRoomTransport;
}): JSX.Element {
  return <Ctx value={props.createTransport}>{props.children}</Ctx>;
}

export function useCreateRoomTransport(): CreateRoomTransport {
  const createTransport = useContext(Ctx);
  if (createTransport === null) {
    throw new Error('RoomTransportFactoryProvider is required');
  }
  return createTransport;
}
