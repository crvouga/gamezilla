import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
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
  readonly bow?: string | undefined;
  readonly testId?: string | undefined;
  readonly selected?: boolean | undefined;
};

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
          const colStart = () => item.col - origin().col;
          const rowStart = () => item.row - origin().row;
          const colSpan = () => (item.orientation === 'h' ? item.length : 1);
          const rowSpan = () => (item.orientation === 'v' ? item.length : 1);
          return (
            <div
              class={styles['shipSlot']}
              data-ship-class={item.ship}
              data-testid={props.origin ? undefined : item.testId}
              data-bow={item.bow}
              data-orientation={item.orientation}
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
