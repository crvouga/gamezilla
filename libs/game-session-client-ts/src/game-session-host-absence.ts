import type { RoomActor } from '@pkgs/room-root-shared-ts/types';

export function gameSessionHostKnownAbsent(view: {
  readonly connected: boolean;
  readonly hasRoster: boolean;
  readonly hostId: string | null;
  readonly myId: string;
  readonly roster: readonly RoomActor[];
}): boolean {
  return (
    view.connected &&
    view.hasRoster &&
    view.hostId !== null &&
    view.hostId !== view.myId &&
    !view.roster.some((actor) => actor.id === view.hostId)
  );
}
