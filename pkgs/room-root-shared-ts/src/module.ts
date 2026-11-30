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
> = Omit<RoomModule<S, C, E, Identity>, 'name' | 'hash' | 'recoverEffects'> & {
  readonly name: string;
  readonly hash?: RoomModule<S, C, E, Identity>['hash'];
  readonly recoverEffects?: RoomModule<S, C, E, Identity>['recoverEffects'];
};

export function defineRoomModule<
  S extends RoomState = RoomState,
  C extends RoomCommandPayload = RoomCommandPayload,
  E extends RoomEvent = RoomEvent,
  Identity = unknown,
>(
  definition: RoomDefinition<S, C, E, Identity>
): RoomModule<S, C, E, Identity> {
  return {
    ...definition,
    name: assertRoomModuleName(definition.name),
    hash: definition.hash ?? hashRoomState,
    recoverEffects: definition.recoverEffects ?? (() => []),
  };
}
