/** @jsxImportSource @solidjs/web */

import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createUniqueId, Match, Show, Switch } from 'solid-js';
import { TrailIcon } from '../trail-arena-parts';
import warehouseStyles from './game-art.module.css';
import styles from './game-tile.module.css';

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

/** Sand inlays, timber barriers and turned pawns share the playing board's finish. */
function Walls(): JSX.Element {
  const id = createUniqueId();
  const paint = (name: string) => `url(#${id}-${name})`;
  return (
    <g class={styles['walls-icon']}>
      <defs>
        <linearGradient id={`${id}-wood`} x2=".8" y2="1">
          <stop stop-color="var(--ui-color-game-quoridor-muted)" />
          <stop offset="1" stop-color="var(--ui-color-game-quoridor-ink)" />
        </linearGradient>
        <linearGradient id={`${id}-sand`} x2=".6" y2="1">
          <stop stop-color="var(--ui-color-game-quoridor-surface)" />
          <stop offset="1" stop-color="var(--ui-color-game-quoridor-canvas)" />
        </linearGradient>
        <radialGradient id={`${id}-light`} cx=".28" cy=".18" r=".8">
          <stop
            stop-color="var(--ui-color-game-quoridor-surface)"
            stop-opacity=".8"
          />
          <stop offset=".45" stop-color="currentColor" stop-opacity="0" />
          <stop
            offset="1"
            stop-color="var(--ui-color-game-quoridor-ink)"
            stop-opacity=".6"
          />
        </radialGradient>
      </defs>
      <rect width="40" height="40" rx="9" fill={paint('wood')} />
      <rect
        x="3"
        y="3"
        width="34"
        height="34"
        rx="6"
        class={styles['walls-well']}
      />
      {[0, 1, 2].flatMap((row) =>
        [0, 1, 2].map((col) => (
          <rect
            x={4 + col * 11}
            y={4 + row * 11}
            width="10"
            height="10"
            rx="1.5"
            fill={paint('sand')}
            class={styles['walls-inlay']}
          />
        ))
      )}
      <g fill={paint('wood')} class={styles['walls-barriers']}>
        <rect x="3" y="13" width="22" height="3" rx="1" />
        <rect x="24" y="15" width="3" height="22" rx="1" />
      </g>
      <path d="M4 13.5h20M24.5 16v19" class={styles['walls-edge']} />
      <g class={styles['walls-red']} transform="translate(10 28)">
        <ellipse cy="5" rx="5.5" ry="2" class={styles['walls-shadow']} />
        <path d="M-4 3q3-2 2-6h4Q1 1 4 3v2h-8z" />
        <circle cy="-4" r="3.5" />
        <path d="M-2-5q0-1 2-1M-2 3h3" class={styles['walls-edge']} />
      </g>
      <g class={styles['walls-gold']} transform="translate(30 8)">
        <ellipse cy="4" rx="4" ry="1.5" class={styles['walls-shadow']} />
        <path d="m0-4 4 4-4 4-4-4z" />
        <path d="m-2 0 2-2" class={styles['walls-edge']} />
      </g>
      <rect
        x=".5"
        y=".5"
        width="39"
        height="39"
        rx="8.5"
        fill={paint('light')}
        class={styles['walls-rim']}
      />
    </g>
  );
}

/** Amber cargo on a slate loading bay, with the board's raised masonry. */
function Crates(): JSX.Element {
  return (
    <g class={warehouseStyles['sokobanWarehouse']}>
      <path class={warehouseStyles['sokobanFloor']} d="M0 0h40v40H0z" />
      <path
        class={warehouseStyles['sokobanJoints']}
        d="M0 13h40M0 26h40M13 0v40M26 0v40"
      />
      <g class={warehouseStyles['sokobanMasonry']}>
        <rect x="2" y="2" width="11" height="7" rx="1" />
        <rect x="15" y="2" width="11" height="7" rx="1" />
        <rect x="28" y="2" width="10" height="7" rx="1" />
        <rect x="2" y="11" width="7" height="11" rx="1" />
      </g>
      <path
        class={warehouseStyles['sokobanCrown']}
        d="M3 8V3h9m4 5V3h9m4 5V3h8M3 21v-9h5"
      />
      <rect
        class={warehouseStyles['sokobanGoal']}
        x="27"
        y="27"
        width="10"
        height="10"
        rx="2"
      />
      <circle class={warehouseStyles['sokobanGoalDot']} cx="32" cy="32" r="2" />
      <path
        class={warehouseStyles['sokobanShadow']}
        d="m10 18 9-7 13 7v17H10z"
      />
      <path class={warehouseStyles['sokobanTop']} d="m10 18 7-7h14l-7 7z" />
      <path class={warehouseStyles['sokobanSide']} d="m24 18 7-7v17l-7 7z" />
      <rect
        class={warehouseStyles['sokobanCargo']}
        x="10"
        y="18"
        width="14"
        height="17"
        rx="1"
      />
      <path
        class={warehouseStyles['sokobanGrain']}
        d="M12 24h10m-10 5h10m-3-16h9"
      />
      <path class={warehouseStyles['sokobanBrace']} d="m12 32 10-12" />
      <path
        class={warehouseStyles['sokobanEdge']}
        d="M11 34V19h12m-12-1 6-6h13"
      />
      <g class={warehouseStyles['sokobanNails']}>
        <circle cx="13" cy="31" r=".8" />
        <circle cx="21" cy="22" r=".8" />
      </g>
    </g>
  );
}

function Paths(): JSX.Element {
  return (
    <>
      <path
        class={warehouseStyles['s1']}
        d="M9 9v22h12"
        fill="none"
        stroke-width="4"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path
        class={warehouseStyles['s2']}
        d="M31 9H19v11h12v11"
        fill="none"
        stroke-width="4"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <circle class={warehouseStyles['c1']} cx="9" cy="9" r="4" />
      <circle class={warehouseStyles['c1']} cx="21" cy="31" r="4" />
      <circle class={warehouseStyles['c2']} cx="31" cy="9" r="4" />
      <circle class={warehouseStyles['c2']} cx="31" cy="31" r="4" />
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

/** A cream letter cross seated in the same garden-green tray as the board. */
function Letters(): JSX.Element {
  const faceId = createUniqueId();
  const trayId = createUniqueId();
  return (
    <g>
      <defs>
        <linearGradient id={faceId} x1="0" y1="0" x2="1" y2="1">
          <stop class={styles['letter-cream']} offset="0" />
          <stop class={styles['letter-honey']} offset="1" />
        </linearGradient>
        <linearGradient id={trayId} x1="0" y1="0" x2="1" y2="1">
          <stop class={styles['letter-sage']} offset="0" />
          <stop class={styles['letter-green']} offset="1" />
        </linearGradient>
      </defs>
      <rect
        fill={`url(#${trayId})`}
        class={styles['letter-rim']}
        x="1"
        y="1"
        width="38"
        height="38"
        rx="8"
      />
      <rect
        class={styles['letter-well']}
        x="4"
        y="4"
        width="32"
        height="32"
        rx="5"
      />
      <path
        class={styles['letter-grid']}
        d="M4 14h32M4 25h32M14 4v32M25 4v32"
      />
      <rect
        class={styles['letter-coral']}
        x="5"
        y="5"
        width="8"
        height="8"
        rx="1"
      />
      <rect
        class={styles['letter-blue']}
        x="27"
        y="27"
        width="8"
        height="8"
        rx="1"
      />
      <LetterPiece
        faceId={faceId}
        transform="translate(5 13) rotate(-9 9 11)"
        letter="A"
        points="1"
      />
      <LetterPiece
        faceId={faceId}
        transform="translate(18 5) rotate(8 9 10)"
        letter="Z"
        points="10"
      />
    </g>
  );
}

function LetterPiece(props: {
  faceId: string;
  transform: string;
  letter: string;
  points: string;
}): JSX.Element {
  return (
    <g transform={props.transform}>
      <rect
        class={styles['letter-shadow']}
        x="0"
        y="2"
        width="17"
        height="19"
        rx="3"
      />
      <rect class={styles['letter-edge']} width="17" height="19" rx="3" />
      <rect
        fill={`url(#${props.faceId})`}
        class={styles['letter-face']}
        width="17"
        height="17"
        rx="3"
      />
      <path class={styles['letter-light']} d="M3 1h11q2 0 2 2" />
      <text
        class={styles['letter-glyph']}
        x="8"
        y="13"
        font-size="13"
        text-anchor="middle"
      >
        {props.letter}
      </text>
      <text class={styles['letter-glyph']} x="12" y="15" font-size="4">
        {props.points}
      </text>
    </g>
  );
}
