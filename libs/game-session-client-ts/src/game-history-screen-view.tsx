import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import { t } from '@lingui/core/macro';
import { GameScreen } from '@pkgs/game-ui-client-ts/game-screen';
import { GameStat } from '@pkgs/game-ui-client-ts/game-stat';
import { Plural, Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge, type BadgeIntent } from '@pkgs/ui-root-client-ts/badge';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { Grid } from '@pkgs/ui-root-client-ts/grid';
import { ChevronRightIcon } from '@pkgs/ui-root-client-ts/icons';
import { HistoryArt } from '@pkgs/ui-root-client-ts/illustration';
import { MainMenuItemRow } from '@pkgs/ui-root-client-ts/main-menu-item-row';
import { MenuList } from '@pkgs/ui-root-client-ts/menu-list';
import { useRelativeTimeLabel } from '@pkgs/ui-root-client-ts/relative-time';
import { SegmentedControl } from '@pkgs/ui-root-client-ts/segmented-control';
import { Skeleton } from '@pkgs/ui-root-client-ts/skeleton';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, Match, Show, Switch } from 'solid-js';
import { FramePersonName } from './game-frame-people';
import type { FramePeople } from './game-frame-view-types';

export type GameHistoryPlayer = {
  readonly person: string;
  readonly plainName: string;
  readonly bot: boolean;
  readonly local: boolean;
};

export type GameHistoryOutcome = 'won' | 'lost' | 'draw' | 'cancelled';

export type GameHistoryRow = {
  readonly id: string;
  readonly players: readonly GameHistoryPlayer[];
  readonly outcome: GameHistoryOutcome | null;
  readonly label: string;
  readonly winners?: readonly GameHistoryPlayer[] | undefined;
  readonly endedAt: string | null;
};

export type GameHistoryScreenViewProps = {
  /** Set when the person may not see this space's games. */
  readonly denial?: DenialView | undefined;
  /** Still reading the finished games. */
  readonly loading: boolean;
  readonly statistics: {
    readonly wins: number;
    readonly losses: number;
    readonly draws: number;
  };
  /** Newest first. */
  readonly records: readonly GameHistoryRow[];
  readonly people?: FramePeople | undefined;
  readonly onSelect: (id: string) => void;
  /** Where a new game starts, for the empty history. */
  readonly onPlay?: (() => void) | undefined;
};

type Filter = 'all' | GameHistoryOutcome;

const SEPARATOR = '\u00a0·\u00a0';

const FILTER_FROM = 6;

const OUTCOME_INTENT: Readonly<Record<GameHistoryOutcome, BadgeIntent>> = {
  won: 'success',
  lost: 'destructive',
  draw: 'neutral',
  cancelled: 'neutral',
};

function HistoryPlayer(props: {
  readonly player: GameHistoryPlayer;
  readonly people?: FramePeople | undefined;
}): JSX.Element {
  return (
    <Show
      when={props.player.person !== ''}
      fallback={
        <Show
          when={props.player.local}
          fallback={
            <Show
              when={props.player.bot}
              fallback={<Trans>No participant</Trans>}
            >
              <Trans>Bot</Trans>
            </Show>
          }
        >
          <Trans>Player on this device</Trans>
        </Show>
      }
    >
      <FramePersonName
        person={props.player.person}
        plainName={props.player.plainName}
        people={props.people}
      />
    </Show>
  );
}

function PlayerNames(props: {
  readonly players: readonly GameHistoryPlayer[];
  readonly join: 'vs' | 'and';
  readonly people?: FramePeople | undefined;
}): JSX.Element {
  return (
    <For each={props.players}>
      {(player, index) => (
        <>
          <Show when={index() > 0}>
            {' '}
            <Show when={props.join === 'and'} fallback={<Trans>vs</Trans>}>
              &amp;
            </Show>{' '}
          </Show>
          <HistoryPlayer player={player} people={props.people} />
        </>
      )}
    </For>
  );
}

/** The players a row names: "vs jordan" to someone who played, "avery vs jordan" otherwise. */
export function HistoryPlayers(props: {
  readonly players: readonly GameHistoryPlayer[];
  readonly played: boolean;
  readonly people?: FramePeople | undefined;
}): JSX.Element {
  return (
    <Show
      when={props.players.length > 0}
      fallback={<Trans>Nobody else joined</Trans>}
    >
      <Show
        when={props.played}
        fallback={
          <PlayerNames
            players={props.players}
            join="vs"
            people={props.people}
          />
        }
      >
        <Trans>vs</Trans>{' '}
        <PlayerNames players={props.players} join="and" people={props.people} />
      </Show>
    </Show>
  );
}

/** The viewer's result in words, coloured to match: Won, Lost, Draw, Cancelled. */
export function OutcomeBadge(props: {
  readonly outcome: GameHistoryOutcome;
}): JSX.Element {
  return (
    <Badge
      size="md"
      intent={OUTCOME_INTENT[props.outcome]}
      dataSet={{ testid: 'game-history-outcome', outcome: props.outcome }}
      label={
        <Switch>
          <Match when={props.outcome === 'won'}>
            <Trans>Won</Trans>
          </Match>
          <Match when={props.outcome === 'lost'}>
            <Trans>Lost</Trans>
          </Match>
          <Match when={props.outcome === 'draw'}>
            <Trans>Draw</Trans>
          </Match>
          <Match when={props.outcome === 'cancelled'}>
            <Trans>Cancelled</Trans>
          </Match>
        </Switch>
      }
    />
  );
}

function RecordCaption(props: {
  readonly record: GameHistoryRow;
  readonly people?: FramePeople | undefined;
}): JSX.Element {
  const ago = useRelativeTimeLabel(() => props.record.endedAt ?? '');
  const winners = () => props.record.winners ?? [];
  return (
    <>
      <Show when={winners().length > 0}>
        <PlayerNames players={winners()} join="and" people={props.people} />{' '}
        <Trans>won</Trans>
      </Show>
      <Show when={winners().length > 0 && props.record.label !== ''}>
        {SEPARATOR}
      </Show>
      {props.record.label}
      <Show when={props.record.endedAt !== null}>
        {SEPARATOR}
        {ago().replaceAll(' ', '\u00a0')}
      </Show>
    </>
  );
}

function RecordRow(props: {
  readonly record: GameHistoryRow;
  readonly people?: FramePeople | undefined;
  readonly onSelect: (id: string) => void;
}): JSX.Element {
  return (
    <MainMenuItemRow
      item={{
        key: props.record.id,
        title: (
          <HistoryPlayers
            players={props.record.players}
            played={props.record.outcome !== null}
            people={props.people}
          />
        ),
        caption: <RecordCaption record={props.record} people={props.people} />,
        trailing: (
          <StackHorizontal align="center" gap="sm">
            <Show
              when={props.record.outcome}
              fallback={
                <Badge
                  size="md"
                  intent="info"
                  dataSet={{
                    testid: 'game-history-outcome',
                    outcome: 'watched',
                  }}
                  label={<Trans>Watched</Trans>}
                />
              }
            >
              {(outcome) => <OutcomeBadge outcome={outcome()} />}
            </Show>
            <ChevronRightIcon size="md" />
          </StackHorizontal>
        ),
        dataSet: { testid: 'game-history-record' },
        onClick: () => props.onSelect(props.record.id),
      }}
    />
  );
}

function ResultFilter(props: {
  readonly filter: Filter;
  readonly onFilter: (filter: Filter) => void;
}): JSX.Element {
  return (
    <SegmentedControl<Filter>
      aria-label={t`Show games by result`}
      segments={[
        { key: 'all', label: t`All` },
        { key: 'won', label: t`Won` },
        { key: 'lost', label: t`Lost` },
        { key: 'draw', label: t`Draws` },
      ]}
      selected={props.filter}
      onSelect={props.onFilter}
      dataSet={{ testid: 'game-history-filter' }}
    />
  );
}

function LoadingRecords(): JSX.Element {
  return (
    <StackVertical gap="sm" testId="game-history-loading">
      <P variant="caption" tone="secondary" role="status">
        <Trans>Loading games…</Trans>
      </P>
      <Skeleton shape="rect" width="100%" height="row" />
      <Skeleton shape="rect" width="100%" height="row" />
      <Skeleton shape="rect" width="100%" height="row" />
    </StackVertical>
  );
}

function NoRecordsYet(props: Pick<GameHistoryScreenViewProps, 'onPlay'>) {
  return (
    <EmptyState
      variant="compact"
      icon={HistoryArt}
      title={<Trans>No finished games yet</Trans>}
      body={
        <Trans>
          Every game you finish here is kept, with each move to replay.
        </Trans>
      }
      action={
        props.onPlay === undefined
          ? undefined
          : { label: <Trans>Play a game</Trans>, onClick: props.onPlay }
      }
      dataSet={{ testid: 'game-history-empty' }}
    />
  );
}

function HistoryRecords(
  props: GameHistoryScreenViewProps & { readonly filter: Filter }
): JSX.Element {
  const shown = createMemo(() =>
    props.filter === 'all'
      ? props.records
      : props.records.filter((record) => record.outcome === props.filter)
  );
  return (
    <Switch
      fallback={
        <MenuList dataSet={{ testid: 'game-history-records' }}>
          <For each={shown()}>
            {(record) => (
              <RecordRow
                record={record}
                people={props.people}
                onSelect={props.onSelect}
              />
            )}
          </For>
        </MenuList>
      }
    >
      <Match when={props.records.length === 0 && props.loading}>
        <LoadingRecords />
      </Match>
      <Match when={props.records.length === 0}>
        <NoRecordsYet onPlay={props.onPlay} />
      </Match>
      <Match when={shown().length === 0}>
        <EmptyState
          variant="compact"
          icon={HistoryArt}
          title={<Trans>No games with this result</Trans>}
          body={<Trans>Choose All to see every finished game.</Trans>}
          dataSet={{ testid: 'game-history-filter-empty' }}
        />
      </Match>
    </Switch>
  );
}

function HistoryStatistics(props: GameHistoryScreenViewProps): JSX.Element {
  const value = (count: number): JSX.Element => (
    <Show when={!props.loading || props.records.length > 0} fallback="–">
      {count}
    </Show>
  );
  return (
    <Surface kind="panel" padding="md" gap="xs">
      <P variant="caption" tone="secondary">
        <Trans>All games</Trans>
      </P>
      <Grid
        columns={3}
        gap="md"
        testId="game-history-statistics"
        dataSet={{
          wins: String(props.statistics.wins),
          losses: String(props.statistics.losses),
          draws: String(props.statistics.draws),
        }}
      >
        <GameStat
          label={<Trans>Wins</Trans>}
          value={value(props.statistics.wins)}
          detail={null}
        />
        <GameStat
          label={<Trans>Losses</Trans>}
          value={value(props.statistics.losses)}
          detail={null}
        />
        <GameStat
          label={<Trans>Draws</Trans>}
          value={value(props.statistics.draws)}
          detail={null}
        />
      </Grid>
    </Surface>
  );
}

/**
 * A game's History and stats, presentational: wins, losses and draws, then
 * the finished game sessions of the space and the person's matched games,
 * newest first, each led by the person's own result, with a filter by
 * result once the list is long, and its loading, empty and denied states.
 * `GameHistory` reads them.
 */
export function GameHistoryScreenView(
  props: GameHistoryScreenViewProps
): JSX.Element {
  const [filter, setFilter] = createSignal<Filter>('all');
  return (
    <Show
      when={props.denial}
      fallback={
        <GameScreen
          screenId="game-history"
          title={<Trans>History and stats</Trans>}
          subtitle={<Trans>Finished games, newest first.</Trans>}
          dataSet={{ component: 'GameHistoryScreen' }}
        >
          <HistoryStatistics {...props} />
          <Show when={props.records.length >= FILTER_FROM}>
            <StackVertical gap="xs">
              <ResultFilter filter={filter()} onFilter={setFilter} />
              <Show when={filter() !== 'all'}>
                <P
                  variant="caption"
                  tone="secondary"
                  role="status"
                  testId="game-history-filter-count"
                >
                  <Plural
                    value={
                      props.records.filter(
                        (record) => record.outcome === filter()
                      ).length
                    }
                    one="# game"
                    other="# games"
                  />{' '}
                  <Trans>· the totals above are for all games</Trans>
                </P>
              </Show>
            </StackVertical>
          </Show>
          <HistoryRecords {...props} filter={filter()} />
        </GameScreen>
      }
    >
      {(denial) => <DenialSurfaceView denial={denial()} />}
    </Show>
  );
}
