import type { ParticipantColor } from '@pkgs/collab-root-shared-ts/participant-color';
import {
  assignParticipantColors,
  resolveParticipantColor,
} from '@pkgs/collab-root-shared-ts/participant-color';
import { useNamedRoomRoster } from '@pkgs/room-root-client-ts/room-clients-context';
import { type Accessor, createMemo } from 'solid-js';

import { SPACE_ROOM_NAME } from './use-space-room-selector';

export function useSpaceParticipantColors(
  _spaceId: string | Accessor<string>
): {
  colorForParticipant: (participantId: string) => ParticipantColor;
  colorsById: Accessor<ReadonlyMap<string, ParticipantColor>>;
} {
  const roster = useNamedRoomRoster(SPACE_ROOM_NAME);

  const colorsById = createMemo(() => {
    const keys = roster().map((c) => c.id);
    return assignParticipantColors(keys);
  });

  const colorForParticipant = (participantId: string): ParticipantColor => {
    const existing = colorsById().get(participantId);
    if (existing !== undefined) return existing;
    return resolveParticipantColor(participantId);
  };

  return { colorForParticipant, colorsById };
}
