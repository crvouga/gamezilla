import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import styles from './battleship-ships.module.css';
import {
  type BattleshipShipClass,
  SHIP_LENGTHS,
  WarshipArtwork,
  type WarshipState,
} from './warship-shapes';

export type { BattleshipShipClass, WarshipState };
export { SHIP_LENGTHS, WarshipArtwork };

export type BattleshipShipOverlayItem = {
  readonly ship: BattleshipShipClass;
  readonly col: number;
  readonly row: number;
  readonly length: number;
  readonly orientation: 'h' | 'v';
  readonly state: WarshipState;
  readonly selected?: boolean | undefined;
};

const ACCENT = 'var(--ui-color-game-battleship-accent)';
const MUTED = 'var(--ui-color-game-battleship-muted)';

function FleetChartSvg(): JSX.Element {
  return (
    <svg
      class={styles['backdropSvg']}
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d="M-40 240 Q210 150 480 230 T1040 190"
        fill="none"
        stroke={MUTED}
        stroke-opacity="0.11"
        stroke-width="2"
      />
      <path
        d="M-40 530 Q260 440 540 520 T1040 480"
        fill="none"
        stroke={MUTED}
        stroke-opacity="0.1"
        stroke-width="2"
      />
      <path
        d="M-40 810 Q280 740 610 820 T1040 770"
        fill="none"
        stroke={MUTED}
        stroke-opacity="0.11"
        stroke-width="2"
      />
      <g opacity="0.12" stroke={ACCENT} fill="none">
        <circle
          cx="500"
          cy="500"
          r="190"
          stroke-width="1.5"
          stroke-dasharray="6 10"
        />
        <circle cx="500" cy="500" r="42" stroke-width="1.5" />
        <path
          d="M500 260 L516 484 L740 500 L516 516 L500 740 L484 516 L260 500 L484 484 Z"
          stroke-width="1.4"
        />
      </g>
    </svg>
  );
}

function TargetRadarSvg(): JSX.Element {
  return (
    <svg
      class={styles['backdropSvg']}
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g fill="none" stroke={ACCENT} stroke-opacity="0.18">
        <circle cx="500" cy="500" r="160" stroke-width="1.6" />
        <circle
          cx="500"
          cy="500"
          r="320"
          stroke-width="1.6"
          stroke-dasharray="8 8"
        />
        <circle cx="500" cy="500" r="470" stroke-width="1.6" />
        <line
          x1="500"
          y1="20"
          x2="500"
          y2="980"
          stroke-width="1.4"
          stroke-dasharray="4 10"
        />
        <line
          x1="20"
          y1="500"
          x2="980"
          y2="500"
          stroke-width="1.4"
          stroke-dasharray="4 10"
        />
      </g>
    </svg>
  );
}

/** Nautical bathymetry or tactical sonar radar backdrop rendered behind Battleship cells. */
export function BattleshipChartBackdrop(props: {
  readonly surface: 'fleet' | 'target';
  readonly cropped?: boolean | undefined;
}): JSX.Element {
  return (
    <div
      class={styles['backdrop']}
      data-battleship-backdrop={props.surface}
      aria-hidden="true"
      {...dataAttrs({ component: 'BattleshipChartBackdrop' })}
    >
      <Show when={props.surface === 'target'} fallback={<FleetChartSvg />}>
        <TargetRadarSvg />
      </Show>
      <Show when={!props.cropped}>
        <Show
          when={props.surface === 'target'}
          fallback={<div class={styles['oceanShimmer']} />}
        >
          <div class={styles['radarSweep']} />
        </Show>
      </Show>
    </div>
  );
}

function overlapsViewport(
  ship: BattleshipShipOverlayItem,
  origin: { readonly col: number; readonly row: number },
  columns: number,
  rows: number
): boolean {
  const endCol = ship.col + (ship.orientation === 'h' ? ship.length : 1);
  const endRow = ship.row + (ship.orientation === 'v' ? ship.length : 1);
  return (
    endCol > origin.col &&
    ship.col < origin.col + columns &&
    endRow > origin.row &&
    ship.row < origin.row + rows
  );
}

/** Continuous multi-cell warship art aligned precisely over the Battleship cell grid. */
export function BattleshipShipsLayer(props: {
  readonly ships: readonly BattleshipShipOverlayItem[];
  readonly columns: number;
  readonly rows: number;
  readonly origin?: { readonly col: number; readonly row: number } | undefined;
}): JSX.Element {
  const origin = () => props.origin ?? { col: 0, row: 0 };
  const visible = () =>
    props.ships.filter((ship) =>
      overlapsViewport(ship, origin(), props.columns, props.rows)
    );
  return (
    <div
      class={styles['shipsLayer']}
      style={{
        '--bs-grid-cols': props.columns,
        '--bs-grid-rows': props.rows,
      }}
      aria-hidden="true"
      {...dataAttrs({ component: 'BattleshipShipsLayer' })}
    >
      <For each={visible()}>
        {(item) => {
          const colStart = () => item.col - origin().col + 1;
          const rowStart = () => item.row - origin().row + 1;
          const colSpan = () => (item.orientation === 'h' ? item.length : 1);
          const rowSpan = () => (item.orientation === 'v' ? item.length : 1);
          return (
            <div
              class={styles['shipSlot']}
              data-ship-class={item.ship}
              data-ship-state={item.state}
              data-selected={item.selected ? 'true' : undefined}
              style={{
                '--ship-col': colStart(),
                '--ship-row': rowStart(),
                '--ship-col-span': colSpan(),
                '--ship-row-span': rowSpan(),
              }}
            >
              <WarshipArtwork
                ship={item.ship}
                orientation={item.orientation}
                state={item.state}
                class={styles['shipSvg']}
              />
            </div>
          );
        }}
      </For>
    </div>
  );
}

/** Miniature horizontal warship silhouette for fleet rosters and drydock selectors. */
export function WarshipBadge(props: {
  readonly ship: BattleshipShipClass;
  readonly state?: WarshipState | undefined;
  readonly size?: 'sm' | 'md' | undefined;
}): JSX.Element {
  return (
    <span
      class={styles['badge']}
      data-size={props.size ?? 'sm'}
      aria-hidden="true"
      {...dataAttrs({ component: 'WarshipBadge' })}
    >
      <WarshipArtwork
        ship={props.ship}
        orientation="h"
        state={props.state ?? 'afloat'}
        class={styles['badgeSvg']}
      />
    </span>
  );
}

/** Ship choice label pairing a miniature warship silhouette with its name. */
export function WarshipChoiceLabel(props: {
  readonly ship: BattleshipShipClass;
  readonly name: string;
}): JSX.Element {
  return (
    <span
      class={styles['choiceLabel']}
      {...dataAttrs({ component: 'WarshipChoiceLabel' })}
    >
      <WarshipBadge ship={props.ship} size="sm" />
      <span>{props.name}</span>
    </span>
  );
}
