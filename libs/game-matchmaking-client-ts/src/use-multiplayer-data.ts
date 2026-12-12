import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { MULTIPLAYER_GAME_COLUMNS } from '@libs/game-matchmaking-shared-ts/game-state';
import type { MatchRoomGame } from '@libs/game-matchmaking-shared-ts/match-room';
import { multiplayerSideOf } from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import { useShownInMode } from '@libs/spaces-client-ts/use-mode-visit';
import { useSpaceCan } from '@libs/spaces-client-ts/use-space-can';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import { type Accessor, createEffect } from 'solid-js';
import {
  awaitsMatchRoom,
  matchingMultiplayerRoomGame,
} from './multiplayer-room-game';
import {
  applyOptimisticGame,
  applyOptimisticSearch,
  isOptimisticGameSettled,
  isOptimisticSearchSettled,
  type OptimisticMatchmaking,
} from './optimistic-matchmaking';
import { useMatchRoom } from './use-match-room';
import { useMatchedGameToday } from './use-matched-game-today';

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

export function useMultiplayerScopeQueries(
  myId: Accessor<string>,
  spaceId: Accessor<string | null | undefined>
) {
  const spaces = createQuery(
    () =>
      sql<{
        host_member_id: string;
      }>`SELECT host_member_id FROM spaces WHERE id = ${spaceId() ?? ''} AND deleted_at IS NULL AND (stopped_at IS NULL AND ended_at IS NULL)`
  );
  const games = createQuery(
    () => sql<MultiplayerGame>`SELECT ${GAME_COLUMNS} FROM chess_multiplayer_games AS g
    JOIN chess_multiplayer_players AS p ON p.game_id = g.id
    JOIN spaces AS s ON s.host_member_id = p.owner_id
    WHERE s.id = ${spaceId() ?? ''} AND s.deleted_at IS NULL AND (s.stopped_at IS NULL AND s.ended_at IS NULL)
      AND p.deleted_at IS NULL AND g.deleted_at IS NULL`
  );
  const searches = createQuery(
    () => sql<MultiplayerSearchRow>`
    SELECT c.search_id, c.standing, c.time_control, c.joined_at_ms
    FROM chess_opponent_searches AS c
    JOIN spaces AS s ON s.host_member_id = c.owner_id
    WHERE s.id = ${spaceId() ?? ''} AND s.deleted_at IS NULL AND (s.stopped_at IS NULL AND s.ended_at IS NULL)
      AND c.deleted_at IS NULL`
  );
  const ratings = createQuery(
    () => sql<MultiplayerRatingRow>`SELECT speed, rating, games FROM chess_multiplayer_ratings
    WHERE owner_id = ${myId()} AND deleted_at IS NULL`
  );
  return { spaces, games, searches, ratings };
}

export function useMultiplayerSpaceWarming(): void {
  const myId = useMyId();
  const spaceId = useSpaceRoomSessionId();
  const sync = useSyncEngineInstance();
  const canWatch = useSpaceCan(
    () => spaceId() ?? '',
    PERMISSION.gameMultiplayerWatch
  );
  useMultiplayerScopeQueries(myId, spaceId);
  useMatchedGameToday();
  createEffect(
    () => (canWatch() ? spaceId() : null),
    (id) => {
      if (!id) return;
      const held = sync.subscribeQueries([
        { name: 'chessMultiplayerSpace', params: { spaceId: id } },
      ]);
      return () => held.unsubscribe();
    }
  );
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
  games: ReturnType<typeof useMultiplayerScopeQueries>['games'],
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

function useOptimisticReconcile(
  rawSearch: Accessor<MultiplayerSearchRow | null>,
  rawGame: Accessor<MultiplayerGame | null>,
  optimistic: OptimisticMatchmaking | undefined
): void {
  if (optimistic === undefined) return;
  createEffect(
    () => {
      const current = optimistic.search();
      return isOptimisticSearchSettled(rawSearch(), rawGame(), current)
        ? (current?.token ?? null)
        : null;
    },
    (token) => {
      if (token !== null) optimistic.settleSearch(token);
    }
  );
  createEffect(
    () => isOptimisticGameSettled(rawGame(), optimistic.game()),
    (settled) => {
      if (settled) optimistic.settleGame();
    }
  );
}

export function useShownMultiplayerGame(
  current: Accessor<MultiplayerGame | null>
): Accessor<MultiplayerGame | null> {
  return useShownInMode(
    current,
    (game) => game.id,
    (game) => game.outcome !== 'ongoing'
  );
}

export function useMultiplayerData(
  gameId: () => string,
  optimistic?: OptimisticMatchmaking
) {
  const myId = useMyId();
  const spaceId = useSpaceRoomSessionId();
  const sync = useSyncEngineInstance();
  const rules = useTurnGames();
  const scope = useMultiplayerScopeQueries(myId, spaceId);
  const { searches, ratings, spaces, games } = scope;
  const seeksForSpace = useSpaceCan(
    () => spaceId() ?? '',
    PERMISSION.matchmakingSeekForSpace
  );
  useSpaceSubscription(spaceId, sync);
  const ownGame = useOwnGame(games, gameId);
  const roomGame = useMatchRoom(() => ownGame()?.id);
  const awaitingRoom = () =>
    awaitsMatchRoom(ownGame(), roomGame.opening(), rules);
  const rawGame = () => {
    const row = ownGame();
    return row === null || awaitingRoom()
      ? null
      : withRoom(row, roomGame.game());
  };
  const rawSearch = () => searches.rows()[0] ?? null;
  useOptimisticReconcile(rawSearch, rawGame, optimistic);
  const current = () =>
    applyOptimisticGame(rawGame(), optimistic?.game() ?? null);
  const game = useShownMultiplayerGame(current);
  const search = () =>
    applyOptimisticSearch(rawSearch(), rawGame(), optimistic?.search() ?? null);
  return {
    gameId,
    myId,
    spaceId,
    seeksForSpace,
    game,
    current,
    rawGame,
    stored: ownGame,
    room: roomGame.room,
    execution: () =>
      matchingMultiplayerRoomGame(ownGame(), roomGame.game())?.execution,
    search,
    rawSearch,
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
