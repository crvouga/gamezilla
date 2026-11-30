import { multiplayerOwner } from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import type { ProfileFinishedMatch } from '@libs/game-matchmaking-shared-ts/profile-finished-matches';
import { useCan } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import {
  type MatchActivityEntry,
  type MatchActivityState,
  ProfileMatchActivityView,
} from './profile-match-activity-view';
import { useProfileFinishedMatches } from './use-profile-finished-matches';

import { useProfileMatchGame } from './use-profile-match-game';

const RECENT_MATCHES = 5;

function matchResult(
  game: ProfileFinishedMatch,
  viewer: string
): MatchActivityEntry['result'] {
  if (game.outcome === 'draw') return 'draw';
  return multiplayerOwner(game, game.outcome) === viewer ? 'won' : 'lost';
}

function AllowedMatchActivity(): JSX.Element {
  const { myId, matches, status, retry } = useProfileFinishedMatches();
  const describeGame = useProfileMatchGame();
  const state = createMemo((): MatchActivityState => {
    const kind = status();
    if (kind !== 'ready') return { kind };
    const rows = matches();
    const viewer = myId();
    let won = 0;
    let drawn = 0;
    for (const row of rows) {
      const result = matchResult(row, viewer);
      if (result === 'won') won += 1;
      if (result === 'draw') drawn += 1;
    }
    const recent = rows.slice(0, RECENT_MATCHES).map((row) => {
      const game = describeGame(row);
      return {
        game: game.name,
        motif: game.motif,
        result: matchResult(row, viewer),
        started: row.created_at,
      };
    });
    return { kind, finished: rows.length, won, drawn, recent };
  });
  return <ProfileMatchActivityView state={state()} onRetry={retry} />;
}

/** Match activity from the same participant-owned game records as finding an opponent. */
export function ProfileMatchActivity(): JSX.Element {
  const allowed = useCan(PERMISSION.matchmakingView);
  return (
    <Show when={allowed()}>
      <AllowedMatchActivity />
    </Show>
  );
}
