import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { multiplayerLinkRoute } from '@libs/game-matchmaking-shared-ts/multiplayer-link';
import {
  multiplayerOwner,
  multiplayerSides,
} from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import { isDailyTimeControl } from '@libs/game-matchmaking-shared-ts/time-control';
import { useEnsureGamesLoaded } from '@libs/spaces-client-ts/games-provider';
import { spaceDetailHref } from '@libs/spaces-client-ts/space-routes';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import {
  useGamePresentation,
  useTurnGames,
} from '@pkgs/turn-game-client-ts/turn-games-context';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { type Accessor, createEffect, createMemo } from 'solid-js';
import { timeControlText } from './time-control-name';

export type DailyMatchPreview = {
  readonly game: string;
  readonly playerId: string;
  readonly myTurn: boolean;
  readonly lastMove: string | null;
  readonly figures: string | null;
};

export type LiveMatchPreview = {
  readonly game: string;
  readonly playerId: string;
  readonly myTurn: boolean;
  readonly timeControl: string;
};

export type UnfinishedGame =
  | {
      readonly kind: 'custom';
      readonly spaceId: string;
      readonly href: string;
    }
  | {
      readonly kind: 'matched';
      readonly gameId: string;
      readonly daily: DailyMatchPreview | null;
      readonly live?: LiveMatchPreview | undefined;
      readonly href: string;
    };

type SeatRow = { readonly space_id: string };
type MatchedRow = Pick<
  MultiplayerGame,
  | 'fen'
  | 'pgn'
  | 'time_control'
  | 'turn'
  | 'white_id'
  | 'black_id'
  | 'red_id'
  | 'blue_id'
>;

type DailyContext = {
  readonly me: string;
  readonly rules: ReturnType<typeof useTurnGames>;
  readonly presentation: ReturnType<typeof useGamePresentation>;
};

function playersOf(game: MatchedRow, me: string) {
  const sides = multiplayerSides(game);
  const own = sides.find((side) => multiplayerOwner(game, side) === me);
  const other =
    sides.length === 2 ? sides.find((side) => side !== own) : undefined;
  return { own, other };
}

function figuresOf(
  game: MatchedRow,
  { own, other }: ReturnType<typeof playersOf>,
  presentation: ReturnType<typeof useGamePresentation>
): string | null {
  const view = presentation(game.fen);
  if (own === undefined || other === undefined) return null;
  const mine = view.frame.seats.stat(game.fen, own);
  const theirs = view.frame.seats.stat(game.fen, other);
  return mine && theirs && mine.label === theirs.label
    ? `${mine.label} ${mine.value} – ${theirs.value}`
    : null;
}

function opponentIdOf(
  game: MatchedRow,
  other: GameSide | undefined,
  myTurn: boolean
): string {
  if (other !== undefined) return multiplayerOwner(game, other);
  return myTurn ? '' : game.turn;
}

function dailyPreview(
  game: MatchedRow,
  { me, rules, presentation }: DailyContext
): DailyMatchPreview | null {
  if (!isDailyTimeControl(game.time_control)) return null;
  const myTurn = game.turn === me;
  const players = playersOf(game, me);
  const moves = rules.turnsForPosition(game.fen)?.moves(game.fen, game.pgn, []);
  return {
    game: presentation(game.fen).name(),
    playerId: opponentIdOf(game, players.other, myTurn),
    myTurn,
    lastMove: moves?.at(-1)?.label ?? null,
    figures: figuresOf(game, players, presentation),
  };
}

function useSeatRows(myId: Accessor<string>) {
  const seats = createQuery(
    () => sql<SeatRow>`
      SELECT c.space_id FROM chess_game_session_seats AS c
      LEFT JOIN spaces AS s ON s.id = c.space_id
      WHERE c.owner_id = ${myId()} AND c.under_way = ${true}
        AND c.deleted_at IS NULL
        AND (s.id IS NULL OR ((s.stopped_at IS NULL AND s.ended_at IS NULL) AND s.deleted_at IS NULL))
      ORDER BY c.updated_at DESC
      LIMIT 1`
  );
  return seats;
}

function useMatchedRows(myId: Accessor<string>) {
  const matched = createQuery(
    () => sql<MatchedRow>`
      SELECT g.fen, g.pgn, g.time_control, g.turn, g.white_id, g.black_id, g.red_id, g.blue_id FROM chess_multiplayer_games AS g
      JOIN chess_multiplayer_players AS p ON p.game_id = g.id
      WHERE p.owner_id = ${myId()} AND p.deleted_at IS NULL
        AND g.deleted_at IS NULL AND g.outcome = ${'ongoing'}
      LIMIT 1`
  );
  return matched;
}

function livePreview(
  game: MatchedRow,
  { me, presentation }: DailyContext
): LiveMatchPreview | undefined {
  if (isDailyTimeControl(game.time_control)) return undefined;
  const myTurn = game.turn === me;
  const players = playersOf(game, me);
  return {
    game: presentation(game.fen).name(),
    playerId: opponentIdOf(game, players.other, myTurn),
    myTurn,
    timeControl: timeControlText(game.time_control),
  };
}

function matchedGame(row: MatchedRow, context: DailyContext): UnfinishedGame {
  const gameId = context.rules.forPosition(row.fen).id;
  return {
    kind: 'matched',
    gameId,
    daily: dailyPreview(row, context),
    live: livePreview(row, context),
    href: multiplayerLinkRoute(gameId),
  };
}

export function useUnfinishedGame(options?: {
  readonly myId?: Accessor<string>;
}): {
  readonly game: Accessor<UnfinishedGame | null>;
  readonly isLoading: Accessor<boolean>;
} {
  const myId = options?.myId ?? useMyId();
  const rules = useTurnGames();
  const presentation = useGamePresentation();
  const ensureGamesLoaded = useEnsureGamesLoaded();
  const seats = useSeatRows(myId);
  const matched = useMatchedRows(myId);
  const needsRules = createMemo(
    () =>
      myId().length > 0 &&
      !seats.isLoading() &&
      !matched.isLoading() &&
      seats.rows()[0] === undefined &&
      matched.rows()[0] !== undefined &&
      rules.games.length === 0
  );
  createEffect(needsRules, (pending) => {
    if (pending) ensureGamesLoaded();
  });
  const isLoading = createMemo(
    () =>
      myId().length > 0 &&
      (seats.isLoading() || matched.isLoading() || needsRules())
  );
  const game = createMemo((): UnfinishedGame | null => {
    if (myId().length === 0 || isLoading()) return null;
    const seat = seats.rows()[0];
    if (seat !== undefined)
      return {
        kind: 'custom',
        spaceId: seat.space_id,
        href: spaceDetailHref(seat.space_id),
      };
    const row = matched.rows()[0];
    if (row === undefined) return null;
    if (!rules.games.some((entry) => entry.rules.recognizes(row.fen))) {
      return null;
    }
    return matchedGame(row, { me: myId(), rules, presentation });
  });
  return { game, isLoading };
}
