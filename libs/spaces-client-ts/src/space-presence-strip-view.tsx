import type { ParticipantColor } from '@pkgs/collab-root-shared-ts/participant-color';
import type { RoomActor } from '@pkgs/room-root-shared-ts/types';
import type { SpacePerson } from './space-person-view';

export type SpacePresenceFace = {
  readonly actor: RoomActor;
  readonly person: SpacePerson | null;
  readonly color: ParticipantColor;
};
