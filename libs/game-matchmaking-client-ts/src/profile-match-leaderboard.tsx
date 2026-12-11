import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { matchLeaderboard } from '@libs/game-matchmaking-shared-ts/profile-match-queries';
import { useDecisionRead } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { AccountAutomationBadge } from '@libs/profile-client-ts/account-automation-badge';
import { useProfileColumn } from '@libs/profile-client-ts/use-profile-column';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { queryRegion } from '@pkgs/sync-engine-client-ts/query-region';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { AbsentWhilePending } from '@pkgs/ui-root-client-ts/absent-while-pending';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Show, Switch } from 'solid-js';
import {
  type MatchLeaderboardState,
  ProfileMatchLeaderboardView,
} from './profile-match-leaderboard-view';
import { MatchLeaderboardSectionPlaceholder } from './profile-match-placeholders';
import { useProfileMatchGame } from './use-profile-match-game';
import { useShownName } from './use-shown-name';

function Opponent(props: { readonly person: string }): JSX.Element {
  const name = useShownName(() => props.person);
  const kind = useProfileColumn(() => props.person, 'accountKind');
  return (
    <>
      {name()}{' '}
      <Show
        when={!kind.isLoading()}
        fallback={<AbsentWhilePending reason="trailing" />}
      >
        <AccountAutomationBadge
          profileId={props.person}
          isBot={kind.value() === 'synthetic'}
        />
      </Show>
    </>
  );
}

export function SyncedMatchLeaderboard(props: {
  readonly userId: string;
  readonly onFindMatch?: (() => void) | undefined;
}): JSX.Element {
  const engine = useSyncEngine();
  const board = createQuery(matchLeaderboard, () => ({
    userId: props.userId,
  }));
  const describeGame = useProfileMatchGame();
  const state = createMemo(
    (): MatchLeaderboardState =>
      queryRegion(board(), (result) => ({
        entries: result.overall.entries,
        games: result.games.map((game) => ({
          id: game.id,
          name: describeGame(game.id).name,
          entries: game.entries,
        })),
      }))
  );
  return (
    <ProfileMatchLeaderboardView
      state={state()}
      myId={props.userId}
      name={(person) => <Opponent person={person} />}
      onRetry={() => void engine.refreshQueries()}
      onFindMatch={props.onFindMatch}
    />
  );
}

/** Only the matched games the current person can see contribute to their board. */
export function ProfileMatchLeaderboard(props: {
  readonly userId?: string | undefined;
}): JSX.Element {
  const router = useRouter();
  const permission = useDecisionRead(PERMISSION.matchmakingView);
  const myId = useMyId();
  const targetId = () => props.userId ?? myId();
  return (
    <Switch>
      <Match when={permission.isLoading()}>
        <MatchLeaderboardSectionPlaceholder />
      </Match>
      <Match when={permission.decision().allowed && targetId() !== ''}>
        <SyncedMatchLeaderboard
          userId={targetId()}
          onFindMatch={() => router.push('/')}
        />
      </Match>
    </Switch>
  );
}
