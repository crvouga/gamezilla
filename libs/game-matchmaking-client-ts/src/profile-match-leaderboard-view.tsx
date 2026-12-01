import type { MatchStanding } from '@libs/game-matchmaking-shared-ts/profile-match-queries';
import { GameSection } from '@pkgs/game-ui-client-ts/game-section';
import { Plural, Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { TournamentsArt } from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { ListEntry, OrderedList } from '@pkgs/ui-root-client-ts/semantic-list';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createSignal, For, Match, Show, Switch } from 'solid-js';
import { MatchLeaderboardPlaceholder } from './profile-match-placeholders';
import type { MatchRegion } from './profile-match-region';
import { SavedResultsCaption } from './saved-results-caption';

export type GameMatchLeaderboard = {
  readonly id: string;
  readonly name: string;
  readonly entries: readonly MatchStanding[];
};

export type MatchLeaderboardValues = {
  readonly entries: readonly MatchStanding[];
  readonly games: readonly GameMatchLeaderboard[];
};

export type MatchLeaderboardState = MatchRegion<MatchLeaderboardValues>;

const INITIAL_PLACES = 3;

function Places(props: {
  readonly entries: readonly MatchStanding[];
  readonly myId: string;
  readonly name: (person: string) => JSX.Element;
}): JSX.Element {
  const { t } = useLingui();
  const [limit, setLimit] = createSignal(INITIAL_PLACES);
  return (
    <StackVertical gap="xs">
      <OrderedList aria-label={t`Players ranked by wins`}>
        <For each={props.entries.slice(0, limit())}>
          {(row) => (
            <ListEntry>
              <MenuRow
                dataSet={{ testid: `profile-standing-${row.person}` }}
                hideChevron
                leading={
                  <Badge
                    intent={row.rank === 1 ? 'reward' : 'neutral'}
                    label={<Trans>#{row.rank}</Trans>}
                  />
                }
                title={
                  <Show
                    when={row.person !== props.myId}
                    fallback={<Trans>You</Trans>}
                  >
                    {props.name(row.person)}
                  </Show>
                }
                caption={
                  <Plural value={row.games} one="# match" other="# matches" />
                }
                value={
                  <Text variant="label" numeral>
                    <Plural value={row.wins} one="# win" other="# wins" />
                  </Text>
                }
              />
            </ListEntry>
          )}
        </For>
      </OrderedList>
      <Show when={props.entries.length > limit()}>
        <Button
          title={t`Show more players`}
          variant="outline"
          intent="neutral"
          size="sm"
          onClick={() => setLimit((current) => current + INITIAL_PLACES)}
        />
      </Show>
    </StackVertical>
  );
}

function Standings(props: {
  readonly values: MatchLeaderboardValues;
  readonly myId: string;
  readonly name: (person: string) => JSX.Element;
}): JSX.Element {
  const { t } = useLingui();
  const [choice, choose] = createSignal('');
  const current = () => props.values.games.find((game) => game.id === choice());
  const options = () => [
    { label: t`All games`, value: '' },
    ...props.values.games.map((game) => ({ label: game.name, value: game.id })),
  ];
  const entries = () => current()?.entries ?? props.values.entries;
  return (
    <Switch
      fallback={
        <Text tone="secondary" testId="profile-leaderboard-empty">
          <Trans>
            Finish a matched game to see how you and your opponents rank by
            wins.
          </Trans>
        </Text>
      }
    >
      <Match when={entries().length > 0}>
        <StackVertical gap="xs">
          <Show when={props.values.games.length > 1}>
            <Select
              size="sm"
              aria-label={t`Choose leaderboard game`}
              surfaceTitle={t`Choose a game`}
              value={current()?.id ?? ''}
              options={options()}
              onValueChange={choose}
              triggerDataSet={{ testid: 'profile-leaderboard-game' }}
            />
          </Show>
          <Text variant="caption" tone="secondary">
            <Trans>Wins in your completed matched games</Trans>
          </Text>
          <Places entries={entries()} myId={props.myId} name={props.name} />
        </StackVertical>
      </Match>
    </Switch>
  );
}

/** The wins earned by the person and each opponent in the matches they played together. */
export function ProfileMatchLeaderboardView(props: {
  readonly state: MatchLeaderboardState;
  readonly myId: string;
  readonly name: (person: string) => JSX.Element;
  readonly onRetry: () => void;
}): JSX.Element {
  const ready = () => (props.state.kind === 'ready' ? props.state : undefined);
  const pending = () =>
    props.state.kind === 'not_downloaded' ? props.state : undefined;
  return (
    <GameSection
      title={<Trans>Match leaderboard</Trans>}
      trailing={<TournamentsArt />}
      dataSet={{ testid: 'profile-match-leaderboard' }}
    >
      <Switch>
        <Match when={props.state.kind === 'reading'}>
          <MatchLeaderboardPlaceholder />
        </Match>
        <Match when={pending()}>
          {(state) => (
            <Switch>
              <Match when={state().sync === 'downloading'}>
                <MatchLeaderboardPlaceholder />
              </Match>
              <Match when={state().sync !== 'downloading'}>
                <ErrorState
                  variant="compact"
                  title={<Trans>Your results aren’t on this device yet</Trans>}
                  body={<Trans>Check your connection and try again.</Trans>}
                  retry={{ onClick: () => props.onRetry() }}
                />
              </Match>
            </Switch>
          )}
        </Match>
        <Match when={props.state.kind === 'denied'}>
          <Text tone="secondary" testId="profile-leaderboard-denied">
            <Trans>This account can’t see match results right now.</Trans>
          </Text>
        </Match>
        <Match when={ready()}>
          {(state) => (
            <StackVertical gap="xs">
              <SavedResultsCaption notice={state().notice} />
              <Standings
                values={state().values}
                myId={props.myId}
                name={props.name}
              />
            </StackVertical>
          )}
        </Match>
      </Switch>
    </GameSection>
  );
}
