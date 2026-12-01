import { useCan } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { AccountAutomationBadge } from '@libs/profile-client-ts/account-automation-badge';
import { useProfileColumn } from '@libs/profile-client-ts/use-profile-column';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { matchLeaderboards } from './match-leaderboard';
import {
  type MatchLeaderboardState,
  ProfileMatchLeaderboardView,
} from './profile-match-leaderboard-view';
import { useProfileFinishedMatches } from './use-profile-finished-matches';
import { useProfileMatchGame } from './use-profile-match-game';
import { useShownName } from './use-shown-name';

function Opponent(props: { readonly person: string }): JSX.Element {
  const name = useShownName(() => props.person);
  const kind = useProfileColumn(() => props.person, 'accountKind');
  return (
    <>
      {name()}{' '}
      <Show when={!kind.isLoading()}>
        <AccountAutomationBadge
          profileId={props.person}
          isBot={kind.value() === 'synthetic'}
        />
      </Show>
    </>
  );
}

function AllowedMatchLeaderboard(): JSX.Element {
  const source = useProfileFinishedMatches();
  const gameOf = useProfileMatchGame();
  const state = createMemo((): MatchLeaderboardState => {
    const kind = source.status();
    return kind === 'ready'
      ? { kind, ...matchLeaderboards(source.matches(), gameOf) }
      : { kind };
  });
  return (
    <ProfileMatchLeaderboardView
      state={state()}
      myId={source.myId()}
      name={(person) => <Opponent person={person} />}
      onRetry={source.retry}
    />
  );
}

/** Only the matched games the current person can see contribute to their board. */
export function ProfileMatchLeaderboard(): JSX.Element {
  const allowed = useCan(PERMISSION.matchmakingView);
  return (
    <Show when={allowed()}>
      <AllowedMatchLeaderboard />
    </Show>
  );
}
