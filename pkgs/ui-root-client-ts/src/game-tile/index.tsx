/** @jsxImportSource @solidjs/web */

import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createUniqueId, Match, Show, Switch } from 'solid-js';
import { TrailIcon } from '../trail-arena-parts';
import styles from './game-tile.module.css';
import { Crates, Letters, Paths, Walls } from './puzzle-art';
import warehouseStyles from './puzzle-art.module.css';

/**
 * The miniature a game is recognised by, named for what is drawn (never for
 * a game): a checkered board, a frame of dropped discs, a fleet on a grid, a
 * fan of cards, a board with walls, letter tiles, a crate on masonry,
 * linked paths, a court with paddles, light trails. Each paints with the
 * playing-surface colors of the board it shows.
 */
export type GameTileMotif =
  | 'checkered'
  | 'discs'
  | 'fleet'
  | 'cards'
  | 'walls'
  | 'letters'
  | 'crates'
  | 'paths'
  | 'court'
  | 'trails';

/** Every motif, in a stable order (stories, conformance). */
export const GAME_TILE_MOTIFS: readonly GameTileMotif[] = [
  'checkered',
  'discs',
  'fleet',
  'cards',
  'walls',
  'letters',
  'crates',
  'paths',
  'court',
  'trails',
];

/**
 * `md` 40px beside a row's title; `lg` 56px beside a game's name; `xl`
 * 96px for a featured board; `hero` heads its own menu at 112–128px.
 * `cover` fills the box
 * it is given, its board centred on the board's own colour, for the face
 * of a game's card. The box sets the shape and the corners.
 */
export type GameTileSize = 'md' | 'lg' | 'xl' | 'hero' | 'cover';

export type GameTileProps = {
  motif: GameTileMotif;
  /** Defaults to `md`. */
  size?: GameTileSize | undefined;
  dataSet?: ComponentDataSet | undefined;
};

const CELLS = [0, 1, 2, 3] as const;

function Checkered(): JSX.Element {
  return (
    <>
      <rect class={warehouseStyles['c2']} width="40" height="40" />
      <g transform="translate(3 3) scale(.85)">
        {CELLS.flatMap((row) =>
          CELLS.map((col) => (
            <rect
              class={
                (row + col) % 2 === 0
                  ? warehouseStyles['c1']
                  : warehouseStyles['c2']
              }
              x={col * 10}
              y={row * 10}
              width="10"
              height="10"
            />
          ))
        )}
      </g>
      <path class={styles['glintLine']} d="M4 36V4h32" />
      <ellipse class={styles['shade']} cx="28" cy="27" rx="9" ry="3" />
      <path
        class={warehouseStyles['c4']}
        stroke="var(--tile-1)"
        stroke-width=".6"
        stroke-linejoin="round"
        d="M21 25q0-5 5-8l1-3-5 3-3-1 1-3 4-5V5l3 3 3-1 1 3q6 3 5 15l2 3H19v-2z"
      />
      <path class={styles['glintLine']} d="M30 12q4 4 3 10M23 26h11" />
      <ellipse class={styles['shade']} cx="15" cy="34" rx="11" ry="3" />
      <path
        class={warehouseStyles['c3']}
        stroke="var(--tile-2)"
        stroke-width=".7"
        stroke-linejoin="round"
        d="M13 9h4v4h4v4h-4v3q5-4 8 0 3 5-5 8v2l5 3v3H5v-3l5-3v-2q-8-3-5-8 3-4 8 0v-3H9v-4h4z"
      />
      <path
        class={warehouseStyles['line']}
        fill="none"
        stroke-width=".8"
        d="M10 27q5 2 10 0M10 31h10M8 34h14"
      />
      <path class={styles['glintLine']} d="M7 23q-1-3 3-2M14 11v4" />
    </>
  );
}

function IconPaints(props: { id: string }): JSX.Element {
  return (
    <defs>
      <linearGradient id={`${props.id}-rack`} x2="0.75" y2="1">
        <stop stop-color="var(--ui-color-game-connect-four-muted)" />
        <stop
          offset="0.35"
          stop-color="var(--ui-color-game-connect-four-surface)"
        />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-connect-four-canvas)"
        />
      </linearGradient>
      <radialGradient id={`${props.id}-hole`} cx="0.65" cy="0.85">
        <stop stop-color="var(--ui-color-game-connect-four-surface)" />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-connect-four-canvas)"
        />
      </radialGradient>
      <linearGradient id={`${props.id}-gloss`} x2="0.7" y2="1">
        <stop
          stop-color="var(--ui-color-game-connect-four-ink)"
          stop-opacity="0.6"
        />
        <stop
          offset="0.45"
          stop-color="var(--ui-color-game-connect-four-ink)"
          stop-opacity="0"
        />
        <stop
          offset="1"
          stop-color="var(--ui-color-game-connect-four-canvas)"
          stop-opacity="0.5"
        />
      </linearGradient>
    </defs>
  );
}

function IconSocket(props: {
  row: number;
  column: number;
  paint: (name: string) => string;
}): JSX.Element {
  const filled = () =>
    props.row >= 2 || (props.row === 1 && props.column === 2);
  const red = () => props.row === 3 || props.column === 2;
  return (
    <g
      transform={`translate(${6.5 + props.column * 9} ${6.5 + props.row * 9})`}
    >
      <circle cy="0.5" r="3.7" fill={props.paint('hole')} />
      <Show when={filled()}>
        <circle
          r="3.25"
          fill={
            red()
              ? 'var(--ui-color-game-connect-four-one)'
              : 'var(--ui-color-game-connect-four-two)'
          }
        />
        <circle r="3.25" fill={props.paint('gloss')} />
        <circle
          r="2.3"
          fill="none"
          stroke="var(--ui-color-game-connect-four-canvas)"
          stroke-opacity="0.35"
          stroke-width="0.5"
        />
        <Show
          when={red()}
          fallback={
            <path
              d="M0-1.2 1.2 0 0 1.2-1.2 0Z"
              fill="var(--ui-color-game-connect-four-canvas)"
            />
          }
        >
          <circle r="0.8" fill="var(--ui-color-game-connect-four-ink)" />
        </Show>
      </Show>
      <path
        d="M-2.8 1.8a3.4 3.4 0 0 0 5.6 0"
        fill="none"
        stroke="var(--ui-color-game-connect-four-muted)"
        stroke-width="0.5"
      />
    </g>
  );
}

/** Cobalt molded rack and stamped counters, lit from the upper left. */
function DiscsIcon(): JSX.Element {
  const id = createUniqueId();
  const paint = (name: string) => `url(#${id}-${name})`;
  return (
    <>
      <IconPaints id={id} />
      <rect width="40" height="40" rx="8" fill={paint('rack')} />
      <rect
        x="1"
        y="1"
        width="38"
        height="37"
        rx="7"
        fill="none"
        stroke="var(--ui-color-game-connect-four-muted)"
        stroke-width="0.6"
      />
      {[0, 1, 2, 3].flatMap((row) =>
        [0, 1, 2, 3].map((column) => (
          <IconSocket row={row} column={column} paint={paint} />
        ))
      )}
    </>
  );
}

/** A steel fleet and glossy pegs set into the same navy chart as the board. */
function Fleet(): JSX.Element {
  const metal = createUniqueId();
  const water = createUniqueId();
  const peg = createUniqueId();
  return (
    <>
      <defs>
        <linearGradient id={metal} x1="0" y1="0" x2="1" y2="1">
          <stop class={warehouseStyles['fleetMetalLight']} />
          <stop offset="0.55" class={warehouseStyles['fleetMetalMid']} />
          <stop offset="1" class={warehouseStyles['fleetMetalDark']} />
        </linearGradient>
        <linearGradient id={water} x1="0" y1="0" x2="1" y2="1">
          <stop class={warehouseStyles['fleetWaterLight']} />
          <stop offset="1" class={warehouseStyles['fleetWaterDark']} />
        </linearGradient>
        <radialGradient id={peg} cx="0.3" cy="0.2" r="0.8">
          <stop class={warehouseStyles['fleetMetalLight']} />
          <stop offset="0.5" class={warehouseStyles['fleetPegMid']} />
          <stop offset="1" class={warehouseStyles['fleetWaterDark']} />
        </radialGradient>
      </defs>
      <rect
        class={warehouseStyles['fleetRim']}
        x="1"
        y="1"
        width="38"
        height="38"
        rx="8"
      />
      <rect fill={`url(#${water})`} x="3" y="3" width="34" height="34" rx="6" />
      <path
        class={warehouseStyles['fleetGrid']}
        d="M4 12h32M4 20h32M4 28h32M12 4v32M20 4v32M28 4v32"
      />
      <g transform="rotate(-35 20 22)">
        <path class={warehouseStyles['fleetShadow']} d="M6 20h23l7 5-7 5H6z" />
        <path fill={`url(#${metal})`} d="M5 17h23l7 5-7 5H5z" />
        <path class={warehouseStyles['fleetDeck']} d="M7 19h20l5 3-5 3H7z" />
        <rect
          fill={`url(#${metal})`}
          x="13"
          y="18"
          width="10"
          height="7"
          rx="2"
        />
        <path
          class={warehouseStyles['fleetHighlight']}
          d="M7 18h20l5 3M14 19h8"
        />
        <path class={warehouseStyles['fleetGrid']} d="M10 20v4m16-4v4" />
      </g>
      <circle class={warehouseStyles['fleetShadow']} cx="10" cy="10" r="4" />
      <circle fill={`url(#${peg})`} cx="9" cy="8" r="3.5" />
      <path class={warehouseStyles['fleetHighlight']} d="M7 8a2 2 0 0 1 2-2" />
      <circle class={warehouseStyles['fleetShadow']} cx="31" cy="32" r="3.5" />
      <circle fill={`url(#${metal})`} cx="30" cy="30" r="3" />
      <path
        class={warehouseStyles['fleetHighlight']}
        d="M28.5 30a1.5 1.5 0 0 1 1.5-1.5"
      />
    </>
  );
}

/** A heart-led paper fan seated in the same padded green felt as the table. */
function Cards(): JSX.Element {
  return (
    <>
      <rect
        class={styles['cardsRail']}
        x="1"
        y="1"
        width="38"
        height="38"
        rx="9"
      />
      <rect
        class={styles['cardsFelt']}
        x="4"
        y="4"
        width="32"
        height="32"
        rx="7"
      />
      <g transform="rotate(-20 20 23)">
        <rect
          class={styles['cardsPaper']}
          x="7"
          y="8"
          width="18"
          height="25"
          rx="2"
        />
        <path
          class={styles['cardsBlack']}
          d="m12 11 2 3-2 3-2-3zm6 7c-5 4-5 7-2 7l-1 2h5l-1-2c3 0 3-3-1-7z"
        />
      </g>
      <g transform="rotate(12 24 22)">
        <rect
          class={styles['cardsPaper']}
          x="16"
          y="8"
          width="18"
          height="25"
          rx="2"
        />
        <path
          class={warehouseStyles['c1']}
          d="M25 26c-7-5-8-8-5-10 2-1 4 0 5 2 1-2 3-3 5-2 3 2 2 5-5 10zM20 14c-3-2-3-3-2-4 1 0 2 0 2 1 1-1 2-1 3-1 1 1 0 2-3 4z"
        />
        <path class={styles['cardsEdge']} d="M18 30h14M18 10v18" />
      </g>
    </>
  );
}

function Court(): JSX.Element {
  return (
    <>
      <path
        class={warehouseStyles['line']}
        d="M20 3v34"
        fill="none"
        stroke-width="1.5"
        stroke-dasharray="3 3"
      />
      <rect
        class={warehouseStyles['c1']}
        x="5"
        y="8"
        width="4"
        height="12"
        rx="2"
      />
      <rect
        class={warehouseStyles['c2']}
        x="31"
        y="19"
        width="4"
        height="12"
        rx="2"
      />
      <ellipse class={styles['shade']} cx="26.5" cy="18.5" rx="3.5" ry="1.5" />
      <circle class={warehouseStyles['c3']} cx="25" cy="15" r="3" />
    </>
  );
}

/**
 * `GameTile` -- a game's small square picture, beside its name wherever a
 * game is picked: a miniature of its playing surface in that surface's own
 * colors, so a list of games reads at a glance. The card radius; decorative
 * (the name beside it says which game), so hidden from assistive
 * technology. A game chooses its motif; the platform never names a game.
 *
 * @example
 * ```tsx
 * <GameTile motif="discs" />
 * ```
 */
export function GameTile(props: GameTileProps): JSX.Element {
  const size = (): GameTileSize => props.size ?? 'md';
  return (
    <span
      class={[
        `${styles['tile']}`,
        {
          'rounded-control': size() === 'md' || size() === 'lg',
          'rounded-card': size() === 'xl' || size() === 'hero',
        },
      ]}
      data-motif={props.motif}
      data-size={size()}
      aria-hidden="true"
      {...dataAttrs({ component: 'GameTile', ...props.dataSet })}
    >
      <span class={styles['miniature']}>
        <svg viewBox="0 0 40 40" class={styles['art']}>
          <Switch>
            <Match when={props.motif === 'checkered'}>
              <Checkered />
            </Match>
            <Match when={props.motif === 'discs'}>
              <DiscsIcon />
            </Match>
            <Match when={props.motif === 'fleet'}>
              <Fleet />
            </Match>
            <Match when={props.motif === 'cards'}>
              <Cards />
            </Match>
            <Match when={props.motif === 'walls'}>
              <Walls />
            </Match>
            <Match when={props.motif === 'letters'}>
              <Letters />
            </Match>
            <Match when={props.motif === 'crates'}>
              <Crates />
            </Match>
            <Match when={props.motif === 'paths'}>
              <Paths />
            </Match>
            <Match when={props.motif === 'court'}>
              <Court />
            </Match>
            <Match when={props.motif === 'trails'}>
              <TrailIcon />
            </Match>
          </Switch>
        </svg>
      </span>
    </span>
  );
}

/**
 * `GameTitleLockup` -- a game's name with its `GameTile` before it, for the
 * title that opens the game's own menu. Lives inside the heading, so the
 * heading still reads as the game's name alone (the tile is decorative).
 */
export function GameTitleLockup(props: {
  /** A `GameTile` (`size="lg"` beside a screen title). */
  tile: JSX.Element;
  children: JSX.Element;
}): JSX.Element {
  return (
    <span
      class={styles['lockup']}
      {...dataAttrs({ component: 'GameTitleLockup' })}
    >
      {props.tile}
      <span class={styles['lockupName']}>{props.children}</span>
    </span>
  );
}
