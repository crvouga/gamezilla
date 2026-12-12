import {
  GameTile,
  type GameTileMotif,
} from '@pkgs/game-ui-client-ts/game-tile';
import { dateTimeFormat } from '@pkgs/intl-format-client-ts/intl-format';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import {
  drawRegion,
  type QueryRegion,
} from '@pkgs/sync-engine-client-ts/query-region';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { MatchmakingArt } from '@pkgs/ui-root-client-ts/illustration';
import { MenuList } from '@pkgs/ui-root-client-ts/menu-list';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MetricStrip } from '@pkgs/ui-root-client-ts/metric-strip';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Match, Show, Switch } from 'solid-js';
import {
  MatchActivityPlaceholder,
  MatchSection,
} from './profile-match-placeholders';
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
export type MatchActivityState = QueryRegion<MatchActivityValues>;

function MatchActivityRow(props: {
  readonly entry: MatchActivityEntry;
}): JSX.Element {
  const { i18n, t } = useLingui();
  const date = createMemo(() =>
    dateTimeFormat(i18n().locale, {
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
  const { t } = useLingui();
  return (
    <StackVertical gap="xl">
      <MatchSection title={<Trans>Match stats</Trans>}>
        <SavedResultsCaption notice={props.state.notice} />
        <MetricStrip
          aria-label={t`Match stats`}
          metrics={[
            {
              label: <Trans>Finished</Trans>,
              value: props.state.values.finished,
              testId: 'profile-matches-finished',
            },
            {
              label: <Trans>Wins</Trans>,
              value: props.state.values.won,
              testId: 'profile-matches-won',
            },
            {
              label: <Trans>Draws</Trans>,
              value: props.state.values.drawn,
              testId: 'profile-matches-drawn',
            },
          ]}
        />
      </MatchSection>
      <MatchSection title={<Trans>Recent match activity</Trans>}>
        <Show
          when={props.state.values.recent.length > 0}
          fallback={
            <Surface kind="panel">
              <EmptyState
                icon={MatchmakingArt}
                variant="compact"
                title={<Trans>No finished matches yet</Trans>}
                body={<Trans>Find an opponent in a space to play one.</Trans>}
                dataSet={{ testid: 'profile-match-activity-empty' }}
              />
            </Surface>
          }
        >
          <MenuList dataSet={{ testid: 'profile-match-activity-feed' }}>
            <For each={props.state.values.recent}>
              {(entry) => <MatchActivityRow entry={entry} />}
            </For>
          </MenuList>
        </Show>
      </MatchSection>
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
    <MatchSection title={<Trans>Match stats</Trans>}>
      <ErrorState
        variant="compact"
        title={props.title}
        body={props.body}
        retry={{ onClick: props.onRetry }}
      />
    </MatchSection>
  );
}

/** A person's all-time match record and recent finishes across their games. */
export function ProfileMatchActivityView(props: {
  readonly state: MatchActivityState;
  readonly onRetry: () => void;
}): JSX.Element {
  return (
    <>
      {drawRegion(props.state, {
        reading: () => <MatchActivityPlaceholder />,
        notDownloaded: (sync) => (
          <MatchRecordPending sync={sync} onRetry={props.onRetry} />
        ),
        denied: () => (
          <Surface kind="panel">
            <EmptyState
              icon={MatchmakingArt}
              variant="compact"
              title={<Trans>Match results are unavailable</Trans>}
              body={
                <Trans>This account can’t see match results right now.</Trans>
              }
              dataSet={{ testid: 'profile-match-activity-denied' }}
            />
          </Surface>
        ),
        ready: (record) => <MatchRecord state={record} />,
      })}
    </>
  );
}
