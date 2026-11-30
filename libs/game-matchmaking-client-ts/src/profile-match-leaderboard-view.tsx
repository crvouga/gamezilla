import { Plural, Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { GameSection } from '@pkgs/ui-root-client-ts/game-section';
import { TournamentsArt } from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { ListEntry, OrderedList } from '@pkgs/ui-root-client-ts/semantic-list';
import { SkeletonContent } from '@pkgs/ui-root-client-ts/skeleton';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createSignal, For, Match, Show, Switch } from 'solid-js';
import type { GameMatchLeaderboard, MatchStanding } from './match-leaderboard';

export type MatchLeaderboardState =
  | { readonly kind: 'loading' | 'failed' }
  | {
      readonly kind: 'ready';
      readonly entries: readonly MatchStanding[];
      readonly games: readonly GameMatchLeaderboard[];
    };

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

/** The wins earned by the person and each opponent in the matches they played together. */
export function ProfileMatchLeaderboardView(props: {
  readonly state: MatchLeaderboardState;
  readonly myId: string;
  readonly name: (person: string) => JSX.Element;
  readonly onRetry: () => void;
}): JSX.Element {
  const { t } = useLingui();
  const [choice, choose] = createSignal('');
  const games = () => (props.state.kind === 'ready' ? props.state.games : []);
  const current = () => games().find((game) => game.id === choice());
  const options = () => [
    { label: t`All games`, value: '' },
    ...games().map((game) => ({ label: game.name, value: game.id })),
  ];
  const entries = () =>
    props.state.kind === 'ready'
      ? (current()?.entries ?? props.state.entries)
      : [];
  return (
    <GameSection
      title={<Trans>Match leaderboard</Trans>}
      trailing={<TournamentsArt />}
      dataSet={{ testid: 'profile-match-leaderboard' }}
    >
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
        <Match when={props.state.kind === 'failed'}>
          <ErrorState
            variant="compact"
            title={<Trans>Your results couldn’t load</Trans>}
            body={<Trans>Check your connection and try again.</Trans>}
            retry={{ onClick: () => props.onRetry() }}
          />
        </Match>
        <Match when={props.state.kind === 'loading'}>
          <SkeletonContent variant="rows" count={2} />
        </Match>
        <Match when={entries().length > 0}>
          <StackVertical gap="xs">
            <Show when={games().length > 1}>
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
    </GameSection>
  );
}
