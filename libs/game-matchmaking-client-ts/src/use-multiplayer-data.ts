import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { MULTIPLAYER_GAME_COLUMNS } from '@libs/game-matchmaking-shared-ts/game-state';
import type { MatchRoomGame } from '@libs/game-matchmaking-shared-ts/match-room';
import { multiplayerSideOf } from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import { type Accessor, createEffect } from 'solid-js';
import {
  awaitsMatchRoom,
  matchingMultiplayerRoomGame,
} from './multiplayer-room-game';
import { useMatchRoom } from './use-match-room';

export type MultiplayerSearchRow = {
  readonly search_id: string;
  readonly standing: string;
  readonly time_control: string | null;
  readonly joined_at_ms: number | null;
};

export type MultiplayerRatingRow = {
  readonly speed: string;
  readonly rating: number;
  readonly games: number;
};

const GAME_COLUMNS = raw(
  MULTIPLAYER_GAME_COLUMNS.map((column) => `g.${column}`).join(', ')
);

function withRoom(
  row: MultiplayerGame,
  candidate: MatchRoomGame | null
): MultiplayerGame {
  const room = matchingMultiplayerRoomGame(row, candidate);
  if (room === null) return row;
  const defined = Object.fromEntries(
    Object.entries(room).filter(([, value]) => value !== undefined)
  );
  return { ...row, ...defined };
}

function useScopeQueries(
  myId: Accessor<string>,
  spaceId: Accessor<string | null | undefined>
) {
  const spaces = createQuery(
    () =>
      sql<{
        host_member_id: string;
      }>`SELECT host_member_id FROM spaces WHERE id = ${spaceId() ?? ''} AND deleted_at IS NULL AND ended_at IS NULL`
  );
  const hostId = () => spaces.rows()[0]?.host_member_id ?? '';
  const games = createQuery(
    () => sql<MultiplayerGame>`SELECT ${GAME_COLUMNS} FROM chess_multiplayer_games AS g
    JOIN chess_multiplayer_players AS p ON p.game_id = g.id
    WHERE p.owner_id = ${hostId()} AND p.deleted_at IS NULL AND g.deleted_at IS NULL`
  );
  const searches = createQuery(
    () => sql<MultiplayerSearchRow>`
    SELECT search_id, standing, time_control, joined_at_ms FROM chess_opponent_searches
    WHERE owner_id = ${hostId()} AND deleted_at IS NULL`
  );
  const ratings = createQuery(
    () => sql<MultiplayerRatingRow>`SELECT speed, rating, games FROM chess_multiplayer_ratings
    WHERE owner_id = ${myId()} AND deleted_at IS NULL`
  );
  return { spaces, games, searches, ratings, hostId };
}

function useSpaceSubscription(
  spaceId: Accessor<string | null | undefined>,
  sync: ReturnType<typeof useSyncEngineInstance>
): void {
  createEffect(spaceId, (id) => {
    if (!id) return;
    const held = sync.subscribeQueries([
      { name: 'chessMultiplayerSpace', params: { spaceId: id } },
    ]);
    void sync.refreshQueries();
    return () => held.unsubscribe();
  });
}

function useOwnGame(
  games: ReturnType<typeof useScopeQueries>['games'],
  gameId: () => string
): () => MultiplayerGame | null {
  const rules = useTurnGames();
  return () =>
    games
      .rows()
      .find(
        (row) =>
          rules.games
            .find((game) => game.rules.id === gameId())
            ?.rules.recognizes(row.fen) === true
      ) ?? null;
}

export function useMultiplayerData(gameId: () => string) {
  const myId = useMyId();
  const spaceId = useSpaceRoomSessionId();
  const sync = useSyncEngineInstance();
  const rules = useTurnGames();
  const scope = useScopeQueries(myId, spaceId);
  const { searches, ratings, hostId, spaces, games } = scope;
  useSpaceSubscription(spaceId, sync);
  const ownGame = useOwnGame(games, gameId);
  const roomGame = useMatchRoom(() => ownGame()?.id);
  const awaitingRoom = () =>
    awaitsMatchRoom(ownGame(), roomGame.opening(), rules);
  const game = () => {
    const row = ownGame();
    return row === null || awaitingRoom()
      ? null
      : withRoom(row, roomGame.game());
  };
  return {
    gameId,
    myId,
    spaceId,
    hostId,
    game,
    stored: ownGame,
    room: roomGame.room,
    execution: () =>
      matchingMultiplayerRoomGame(ownGame(), roomGame.game())?.execution,
    search: () => searches.rows()[0] ?? null,
    ratings: ratings.rows,
    participant: () => {
      const current = game();
      return current !== null && multiplayerSideOf(current, myId()) !== null;
    },
    scopeLoading: () => spaces.isLoading() || games.isLoading(),
    loading: () =>
      searches.isLoading() || ratings.isLoading() || awaitingRoom(),
  };
}

export type MultiplayerData = ReturnType<typeof useMultiplayerData>;
