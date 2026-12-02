import { useAccountIdRead } from '@libs/auth-client-ts/use-current-account-id';
import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type {
  LiveActivity,
  LiveHeartbeat,
} from '@libs/observatory-shared-ts/live-session';
import { placeOfRoute } from '@libs/observatory-shared-ts/live-session';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import {
  useGamePresentation,
  useTurnGames,
} from '@pkgs/turn-game-client-ts/turn-games-context';
import { usePathname } from '@pkgs/ui-root-client-ts/app-router';
import { type Accessor, createMemo } from 'solid-js';

type ControlRow = { readonly time_control: string | null };

/** A game context that is not mounted here reads as absent, not as a failure. */
function optionalContext<Value>(read: () => Value): Value | null {
  try {
    return read();
  } catch {
    return null;
  }
}

function useGameName(): (control: string | null) => string | null {
  const rules = optionalContext(useTurnGames);
  const presentation =
    rules === null ? null : optionalContext(useGamePresentation);
  return (control) => {
    if (rules === null || presentation === null) return null;
    try {
      return presentation(rules.forControl(control ?? '').initial()).name();
    } catch {
      return null;
    }
  };
}

export function useLiveActivity(): Accessor<LiveHeartbeat | null> {
  const pathname = usePathname();
  const account = useAccountIdRead();
  const myId = useMyId();
  const gameName = useGameName();
  const { rows: searchingRows, isLoading: searchingLoading } = createQuery(
    () => sql<ControlRow>`SELECT time_control FROM chess_opponent_searches
      WHERE owner_id = ${myId()} AND standing = ${'waiting'} AND deleted_at IS NULL LIMIT 1`
  );
  const { rows: playingRows, isLoading: playingLoading } = createQuery(
    () => sql<ControlRow>`SELECT g.time_control FROM chess_multiplayer_games AS g
      JOIN chess_multiplayer_players AS p ON p.game_id = g.id
      WHERE p.owner_id = ${myId()} AND p.deleted_at IS NULL AND g.deleted_at IS NULL
        AND g.outcome = ${'ongoing'} LIMIT 1`
  );
  return createMemo(
    () => {
      if (!account.isHydrated() || searchingLoading() || playingLoading())
        return null;
      const looking = searchingRows()[0];
      const game = playingRows()[0];
      const activity: LiveActivity =
        game !== undefined
          ? 'playing'
          : looking !== undefined
            ? 'looking'
            : 'browsing';
      const control = game?.time_control ?? looking?.time_control ?? null;
      return {
        place: placeOfRoute(pathname()),
        activity,
        game: activity === 'browsing' ? null : gameName(control),
      };
    },
    {
      equals: (a, b) =>
        a === b ||
        (a !== null &&
          b !== null &&
          a.place === b.place &&
          a.activity === b.activity &&
          a.game === b.game),
    }
  );
}
