import { useMyId } from '@libs/auth-client-ts/use-current-user';
import {
  matchActivity,
  matchRecord,
} from '@libs/game-matchmaking-shared-ts/profile-match-queries';
import { useCan } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import {
  type MatchActivityState,
  ProfileMatchActivityView,
} from './profile-match-activity-view';
import { matchRegionPair } from './profile-match-region';
import { useProfileMatchGame } from './use-profile-match-game';

export function SyncedMatchActivity(props: {
  readonly userId: string;
}): JSX.Element {
  const engine = useSyncEngine();
  const record = createQuery(matchRecord, () => ({ userId: props.userId }));
  const activity = createQuery(matchActivity, () => ({ userId: props.userId }));
  const describeGame = useProfileMatchGame();
  const state = createMemo(
    (): MatchActivityState =>
      matchRegionPair(record(), activity(), (totals, latest) => ({
        ...totals,
        recent: latest.recent.map((entry) => {
          const game = describeGame(entry.gameId);
          return {
            game: game.name,
            motif: game.motif,
            result: entry.result,
            started: entry.startedAt,
          };
        }),
      }))
  );
  return (
    <ProfileMatchActivityView
      state={state()}
      onRetry={() => void engine.refreshQueries()}
    />
  );
}

/** The person's own match record and latest finishes, read from the synced results. */
export function ProfileMatchActivity(): JSX.Element {
  const allowed = useCan(PERMISSION.matchmakingView);
  const myId = useMyId();
  return (
    <Show when={allowed() && myId() !== ''}>
      <SyncedMatchActivity userId={myId()} />
    </Show>
  );
}
