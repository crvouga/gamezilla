import type {
  GameSession,
  GameSessions,
} from '@libs/game-session-shared-ts/game-session-state';
import { useSpaceHostConnection } from '@libs/spaces-client-ts/use-space-host-connection';
import { useSpaceRoomStatusField } from '@libs/spaces-client-ts/use-space-room-selector';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { type Accessor, createMemo } from 'solid-js';

function clockTransition(
  before: GameSession | null | undefined,
  after: GameSession | null
): boolean {
  return (
    before?.status === 'active' &&
    after?.status === 'active' &&
    after.id === before.id &&
    after.revision === before.revision &&
    after.moves.length === before.moves.length &&
    (after.turnStartedAt === null) !== (before.turnStartedAt === null)
  );
}

export function useVisibleGameSessions(received: Accessor<GameSessions>) {
  const connection = useSpaceHostConnection();
  const engine = useSyncEngine();
  const currentRoom = useSpaceRoomStatusField('isSynced');
  return createMemo<GameSessions>((previous) => {
    const games = received();
    if (
      connection() === 'ready' ||
      (currentRoom() &&
        (games.current?.status === 'completed' ||
          games.current?.status === 'cancelled' ||
          clockTransition(previous?.current, games.current))) ||
      (engine.status().online && games.current?.status === 'cancelled')
    )
      return games;
    return previous?.current === null ? games : (previous ?? games);
  });
}
