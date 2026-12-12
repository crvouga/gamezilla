import type { LocalSimulationSession } from '@libs/game-session-shared-ts/simulation-local-session';
import {
  RequestSimulationSnapshot,
  SimulationStateChanged,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import type { SpaceOpenRoomEntry } from '@libs/spaces-client-ts/space-open-rooms-store';

export function forwardLocalSimulation(
  local: LocalSimulationSession,
  room: {
    readonly live: Pick<SpaceOpenRoomEntry['room']['live'], 'watch' | 'send'>;
  }
): () => void {
  const snapshots = local.subscribe((message) => {
    if (SimulationStateChanged.is(message)) {
      room.live.send(message);
    }
  });
  const requests = room.live.watch((message) => {
    if (RequestSimulationSnapshot.is(message) && local.isReady())
      local.send(message);
  });
  return () => {
    snapshots();
    requests();
  };
}
