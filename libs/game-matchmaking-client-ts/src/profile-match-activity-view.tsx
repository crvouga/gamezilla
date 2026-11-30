import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { GameStat } from '@pkgs/ui-root-client-ts/game-stat';
import {
  GameTile,
  type GameTileMotif,
} from '@pkgs/ui-root-client-ts/game-tile';
import { Grid } from '@pkgs/ui-root-client-ts/grid';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { MenuList } from '@pkgs/ui-root-client-ts/menu-list';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Match, Show, Switch } from 'solid-js';

export type MatchActivityEntry = {
  readonly game: string;
  readonly motif: GameTileMotif | undefined;
  readonly result: 'won' | 'lost' | 'draw';
  readonly started: string;
};
export type MatchActivityState =
  | { readonly kind: 'loading' | 'failed' }
  | {
      readonly kind: 'ready';
      readonly finished: number;
      readonly won: number;
      readonly drawn: number;
      readonly recent: readonly MatchActivityEntry[];
    };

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
      <Card>
        <H2 size="subtitle">
          <Trans>Match stats</Trans>
        </H2>
        <Grid columns={3} gap="sm">
          <GameStat
            label={<Trans>Finished</Trans>}
            value={props.state.finished}
            dataSet={{ testid: 'profile-matches-finished' }}
          />
          <GameStat
            label={<Trans>Wins</Trans>}
            value={props.state.won}
            dataSet={{ testid: 'profile-matches-won' }}
          />
          <GameStat
            label={<Trans>Draws</Trans>}
            value={props.state.drawn}
            dataSet={{ testid: 'profile-matches-drawn' }}
          />
        </Grid>
      </Card>
      <StackVertical gap="sm">
        <H2 size="subtitle">
          <Trans>Recent match activity</Trans>
        </H2>
        <Show
          when={props.state.recent.length > 0}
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
            <For each={props.state.recent}>
              {(entry) => <MatchActivityRow entry={entry} />}
            </For>
          </MenuList>
        </Show>
      </StackVertical>
    </StackVertical>
  );
}

/** A person's all-time match record and recent finishes across their games. */
export function ProfileMatchActivityView(props: {
  readonly state: MatchActivityState;
  readonly onRetry: () => void;
}): JSX.Element {
  const ready = () => (props.state.kind === 'ready' ? props.state : undefined);
  return (
    <Switch>
      <Match when={props.state.kind === 'loading'}>
        <LoadingState
          variant="compact"
          caption={<Trans>Loading match activity</Trans>}
        />
      </Match>
      <Match when={props.state.kind === 'failed'}>
        <ErrorState
          variant="compact"
          title={<Trans>Match activity couldn’t load</Trans>}
          body={<Trans>Reconnect and try again to see your results.</Trans>}
          retry={{ onClick: props.onRetry }}
        />
      </Match>
      <Match when={ready()}>
        {(record) => <MatchRecord state={record()} />}
      </Match>
    </Switch>
  );
}
