import { hashRoomState } from './hash-room-state';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomModule,
  RoomState,
} from './types';
import { assertRoomModuleName } from './types';

export type RoomDefinition<
  S extends RoomState = RoomState,
  C extends RoomCommandPayload = RoomCommandPayload,
  E extends RoomEvent = RoomEvent,
  Identity = unknown,
> = {
  readonly name: string;
  readonly commands: Omit<RoomModule<S, C, E, Identity>['commands'], 'hash'> & {
    readonly hash?: (state: S) => string;
  };
  readonly effects?: Partial<RoomModule<S, C, E, Identity>['effects']>;
  readonly connections?: RoomModule<S, C, E, Identity>['connections'];
  readonly live?: RoomModule<S, C, E, Identity>['live'];
};

export function defineRoom<
  S extends RoomState = RoomState,
  C extends RoomCommandPayload = RoomCommandPayload,
  E extends RoomEvent = RoomEvent,
  Identity = unknown,
>(
  definition: RoomDefinition<S, C, E, Identity>
): RoomModule<S, C, E, Identity> {
  return {
    name: assertRoomModuleName(definition.name),
    commands: {
      ...definition.commands,
      hash: definition.commands.hash ?? hashRoomState,
    },
    effects: {
      recover: definition.effects?.recover ?? (() => []),
      handlers: definition.effects?.handlers ?? [],
    },
    connections: definition.connections ?? {},
    ...(definition.live === undefined ? {} : { live: definition.live }),
  };
}
