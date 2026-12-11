import type { LocalSimulationSession } from '@libs/game-session-shared-ts/simulation-local-session';
import {
  RequestSimulationSnapshot,
  SimulationStateChanged,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import type { SpaceOpenRoomEntry } from '@libs/spaces-client-ts/space-open-rooms-store';

export function forwardLocalSimulation(
  local: LocalSimulationSession,
  room: Pick<SpaceOpenRoomEntry['room'], 'sendSignal' | 'subscribeSignal'>
): () => void {
  const snapshots = local.subscribe((message) => {
    if (SimulationStateChanged.is(message)) {
      room.sendSignal(message);
    }
  });
  const requests = room.subscribeSignal((message) => {
    if (RequestSimulationSnapshot.is(message) && local.isReady())
      local.send(message);
  });
  return () => {
    snapshots();
    requests();
  };
}
