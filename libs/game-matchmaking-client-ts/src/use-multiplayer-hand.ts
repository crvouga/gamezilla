import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import type { Accessor } from 'solid-js';

export function useMultiplayerHand(
  game: Accessor<MultiplayerGame | null>,
  myId: Accessor<string>
): Accessor<string | null> {
  const own = createQuery(
    () => sql<{ hand: string }>`SELECT hand FROM chess_multiplayer_hands
    WHERE game_id = ${game()?.id ?? ''} AND owner_id = ${myId()} AND deleted_at IS NULL`
  );
  return () => own.rows()[0]?.hand ?? null;
}
