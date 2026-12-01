// @io-wall-ok locale
import { GameStat } from '@pkgs/game-ui-client-ts/game-stat';
import {
  GameTile,
  type GameTileMotif,
} from '@pkgs/game-ui-client-ts/game-tile';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { Grid } from '@pkgs/ui-root-client-ts/grid';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { MenuList } from '@pkgs/ui-root-client-ts/menu-list';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { SkeletonContent } from '@pkgs/ui-root-client-ts/skeleton';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Match, Show, Switch } from 'solid-js';
import { MatchActivityPlaceholder } from './profile-match-placeholders';
import type { MatchRegion } from './profile-match-region';
import { SavedResultsCaption } from './saved-results-caption';

export type MatchActivityEntry = {
  readonly game: string;
  readonly motif: GameTileMotif | undefined;
  readonly result: 'won' | 'lost' | 'draw';
  readonly started: string;
};
export type MatchActivityValues = {
  readonly finished: number;
  readonly won: number;
  readonly drawn: number;
  readonly recent: readonly MatchActivityEntry[];
};
export type MatchActivityState = MatchRegion<MatchActivityValues>;

function MatchActivityRow(props: {
  readonly entry: MatchActivityEntry;
}): JSX.Element {
  const { i18n, t } = useLingui();
  const date = createMemo(() =>
    new Intl.DateTimeFormat(i18n().locale, {
      dateStyle: 'medium',
    }).format(new Date(props.entry.started))
  );
  return (
    <MenuRow
      leading={
        <Show when={props.entry.motif}>
          {(motif) => <GameTile motif={motif()} />}
        </Show>
      }
      title={props.entry.game}
      caption={t`Started ${date()}`}
      value={
        <Switch>
          <Match when={props.entry.result === 'won'}>
            <Badge label={<Trans>Won</Trans>} intent="success" />
          </Match>
          <Match when={props.entry.result === 'lost'}>
            <Badge label={<Trans>Lost</Trans>} intent="neutral" />
          </Match>
          <Match when={props.entry.result === 'draw'}>
            <Badge label={<Trans>Draw</Trans>} intent="info" />
          </Match>
        </Switch>
      }
    />
  );
}

function MatchRecord(props: {
  readonly state: Extract<MatchActivityState, { kind: 'ready' }>;
}): JSX.Element {
  return (
    <StackVertical gap="lg">
      <SavedResultsCaption notice={props.state.notice} />
      <Card>
        <H2 size="subtitle">
          <Trans>Match stats</Trans>
        </H2>
        <Grid columns={3} gap="sm">
          <GameStat
            label={<Trans>Finished</Trans>}
            value={props.state.values.finished}
            dataSet={{ testid: 'profile-matches-finished' }}
          />
          <GameStat
            label={<Trans>Wins</Trans>}
            value={props.state.values.won}
            dataSet={{ testid: 'profile-matches-won' }}
          />
          <GameStat
            label={<Trans>Draws</Trans>}
            value={props.state.values.drawn}
            dataSet={{ testid: 'profile-matches-drawn' }}
          />
        </Grid>
      </Card>
      <Card>
        <H2 size="subtitle">
          <Trans>Recent match activity</Trans>
        </H2>
        <Show
          when={props.state.values.recent.length > 0}
          fallback={
            <EmptyState
              align="start"
              variant="compact"
              title={<Trans>No finished matches yet</Trans>}
              body={
                <Trans>
                  Find an opponent in a space. Your result will appear here when
                  the match ends.
                </Trans>
              }
              dataSet={{ testid: 'profile-match-activity-empty' }}
            />
          }
        >
          <MenuList dataSet={{ testid: 'profile-match-activity-feed' }}>
            <For each={props.state.values.recent}>
              {(entry) => <MatchActivityRow entry={entry} />}
            </For>
          </MenuList>
        </Show>
      </Card>
    </StackVertical>
  );
}

function MatchRecordPending(props: {
  readonly sync: 'downloading' | 'offline' | 'failed';
  readonly onRetry: () => void;
}): JSX.Element {
  return (
    <Switch fallback={<MatchActivityPlaceholder />}>
      <Match when={props.sync === 'offline'}>
        <MatchRecordError
          title={<Trans>Your match results aren’t on this device yet</Trans>}
          body={<Trans>Reconnect and they will download automatically.</Trans>}
          onRetry={props.onRetry}
        />
      </Match>
      <Match when={props.sync === 'failed'}>
        <MatchRecordError
          title={<Trans>Match results couldn’t load</Trans>}
          body={<Trans>Try again to download your results.</Trans>}
          onRetry={props.onRetry}
        />
      </Match>
    </Switch>
  );
}

function MatchRecordError(props: {
  readonly title: JSX.Element;
  readonly body: JSX.Element;
  readonly onRetry: () => void;
}): JSX.Element {
  return (
    <StackVertical gap="lg">
      <Card>
        <H2 size="subtitle">
          <Trans>Match stats</Trans>
        </H2>
        <ErrorState
          variant="compact"
          title={props.title}
          body={props.body}
          retry={{ onClick: props.onRetry }}
        />
      </Card>
      <Card>
        <H2 size="subtitle">
          <Trans>Recent match activity</Trans>
        </H2>
        <SkeletonContent variant="rows" count={2} />
      </Card>
    </StackVertical>
  );
}

/** A person's all-time match record and recent finishes across their games. */
export function ProfileMatchActivityView(props: {
  readonly state: MatchActivityState;
  readonly onRetry: () => void;
}): JSX.Element {
  const pending = () =>
    props.state.kind === 'not_downloaded' ? props.state : undefined;
  const ready = () => (props.state.kind === 'ready' ? props.state : undefined);
  return (
    <Switch>
      <Match when={props.state.kind === 'reading'}>
        <MatchActivityPlaceholder />
      </Match>
      <Match when={pending()}>
        {(state) => (
          <MatchRecordPending sync={state().sync} onRetry={props.onRetry} />
        )}
      </Match>
      <Match when={props.state.kind === 'denied'}>
        <EmptyState
          align="start"
          variant="compact"
          title={<Trans>Match results are unavailable</Trans>}
          body={<Trans>This account can’t see match results right now.</Trans>}
          dataSet={{ testid: 'profile-match-activity-denied' }}
        />
      </Match>
      <Match when={ready()}>
        {(record) => <MatchRecord state={record()} />}
      </Match>
    </Switch>
  );
}
