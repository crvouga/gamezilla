import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { iconPixels } from '@pkgs/ui-root-client-ts/create-icon';
import { VictoryArt } from '@pkgs/ui-root-client-ts/illustration';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { componentId, dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';
import { formatOrdinal } from '../game-ordinal';
import { GameStat } from '../game-stat/index';

/**
 * Game over: how it ended, who placed where, and the numbers of a solo run.
 *
 * - `GameResultHeadline`: the outcome in the `displayXl` style ("You win",
 *   "You came 2nd", "Erin wins") and an optional caption line (the reason).
 * - `GameStandings`: one to eight players in finishing order, as an ordered
 *   list in a panel. Each row: the place ("1st", supplied or computed from
 *   `place`), a trophy beside a winner's place unless everyone tied,
 *   avatar, name (truncated), score in the `stat` style and an optional
 *   readiness tag ("Ready", "Not ready"). The viewer's row is the soft
 *   tint with the accent bar at its start edge, and `aria-current`.
 * - `GameStatTiles`: a grid of `GameStat` tiles for a solo game's numbers.
 *
 * Every word is the caller's.
 */
export function GameResultHeadline(props: {
  title: JSX.Element;
  /** One line under the headline: the reason, a rating change. */
  caption?: JSX.Element | undefined;
  dataSet?: ComponentDataSet | undefined;
}): JSX.Element {
  return (
    <div
      class="box gap-2 min-w-0"
      {...dataAttrs({ component: 'GameResultHeadline', ...props.dataSet })}
    >
      <h2 class="text textDisplayXl">{props.title}</h2>
      <Show when={props.caption}>
        <p class="text textBody text-text-secondary">{props.caption}</p>
      </Show>
    </div>
  );
}

export type GameStandingReadiness = { label: JSX.Element; ready: boolean };

export type GameStandingRow = {
  id: string;
  place: number;
  ordinal?: string | undefined;
  name: string;
  avatar?: JSX.Element;
  score?: string | null | undefined;
  readiness?: GameStandingReadiness | null | undefined;
  you?: boolean | undefined;
  testId?: string | undefined;
};

export type GameStandingsProps = {
  /** One to eight rows; shown in order of `place`. */
  rows: readonly GameStandingRow[];
  /** Names the list (`Standings`). */
  'aria-label': string;
  /** What the score is, for a listener (`Points`). */
  scoreLabel?: string | null | undefined;
  dataSet?: ComponentDataSet | undefined;
};

const STANDING_AVATAR_SIZE = 'sm';

function StandingScore(props: {
  score: string;
  label: string | null | undefined;
}): JSX.Element {
  return (
    <span class="text textStat textNumeral shrink-0 whitespace-nowrap">
      <Show when={props.label}>
        {(label) => <VisuallyHidden>{`${label()} `}</VisuallyHidden>}
      </Show>
      {props.score}
    </span>
  );
}

const STANDING_TROPHY_SIZE = 20;

function StandingPlace(props: {
  row: GameStandingRow;
  locale: string;
  winner: boolean;
  you: boolean;
}): JSX.Element {
  return (
    <span
      class={[
        'text textLabel textNumeral inline-flex items-center gap-1 min-w-12 shrink-0',
        {
          'text-reward': props.winner,
          'text-on-primary-soft': props.you && !props.winner,
        },
      ]}
    >
      {props.row.ordinal ?? formatOrdinal(props.row.place, props.locale)}
      <Show when={props.winner}>
        <VictoryArt size={iconPixels(STANDING_TROPHY_SIZE)} />
      </Show>
    </span>
  );
}

function StandingAvatar(props: {
  avatar: GameStandingRow['avatar'];
}): JSX.Element {
  return (
    <span class="box shrink-0" aria-hidden="true">
      <Show
        when={props.avatar}
        fallback={<Avatar size={STANDING_AVATAR_SIZE} />}
      >
        {props.avatar}
      </Show>
    </span>
  );
}

function StandingRow(props: {
  row: GameStandingRow;
  scoreLabel: string | null | undefined;
  ranked: boolean;
}): JSX.Element {
  const { i18n } = useLingui();
  const winner = (): boolean => props.ranked && props.row.place === 1;
  const you = (): boolean => props.row.you === true;
  return (
    <li
      class="panelItem"
      aria-current={you() ? 'true' : undefined}
      data-component={componentId('GameStandingRow')}
      data-place={String(props.row.place)}
      data-you={you() ? 'true' : undefined}
      data-testid={props.row.testId}
    >
      <div
        class={[
          'box flex-row items-center gap-3 pe-4 ps-3 py-2 min-h-14 border-s-4 border-transparent',
          { 'bg-tint-subtle border-s-tint': you() },
        ]}
      >
        <StandingPlace
          row={props.row}
          locale={i18n().locale}
          winner={winner()}
          you={you()}
        />
        <StandingAvatar avatar={props.row.avatar} />
        <span
          class={[
            'text textLabel flex-1 min-w-0 truncate',
            { 'text-on-primary-soft': you() },
          ]}
        >
          {props.row.name}
        </span>
        <Show when={props.row.readiness}>
          {(readiness) => (
            <Badge
              label={readiness().label}
              intent={readiness().ready ? 'success' : 'neutral'}
            />
          )}
        </Show>
        <Show when={props.row.score}>
          {(score) => (
            <StandingScore score={score()} label={props.scoreLabel} />
          )}
        </Show>
      </div>
    </li>
  );
}

export function GameStandings(props: GameStandingsProps): JSX.Element {
  const rows = createMemo(() =>
    [...props.rows].sort((a, b) => a.place - b.place)
  );
  const ranked = createMemo(() => rows().some((row) => row.place !== 1));
  return (
    <ol
      class="panel"
      aria-label={props['aria-label']}
      {...dataAttrs({ component: 'GameStandings', ...props.dataSet })}
    >
      <For each={rows()}>
        {(row) => (
          <StandingRow
            row={row}
            scoreLabel={props.scoreLabel}
            ranked={ranked()}
          />
        )}
      </For>
    </ol>
  );
}

export type GameStatTile = {
  id: string;
  label: JSX.Element;
  value: JSX.Element;
  detail?: JSX.Element | undefined;
  dataSet?: ComponentDataSet | undefined;
};

export function GameStatTiles(props: {
  tiles: readonly GameStatTile[];
  /** Names the group of numbers. */
  'aria-label'?: string | undefined;
  dataSet?: ComponentDataSet | undefined;
}): JSX.Element {
  return (
    <ul
      class="grid grid-cols-2 sm:grid-cols-3 gap-2"
      aria-label={props['aria-label']}
      {...dataAttrs({ component: 'GameStatTiles', ...props.dataSet })}
    >
      <For each={props.tiles}>
        {(tile) => (
          <li
            class="card min-w-0"
            data-stat={tile.id}
            {...dataAttrs(tile.dataSet)}
          >
            <GameStat
              label={tile.label}
              value={tile.value}
              detail={tile.detail}
            />
          </li>
        )}
      </For>
    </ul>
  );
}
