import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import {
  type BattleshipShipClass,
  WarshipBadge,
} from '../battleship-ships/index';
import styles from './battleship-fleet-roster.module.css';

export type FleetRosterShip = {
  readonly id: BattleshipShipClass;
  readonly name: string;
  readonly length: number;
  readonly hits: number;
  readonly sunk: boolean;
};

/** Compact tactical silhouette strip showing afloat, damaged, and sunk warships. */
export function BattleshipFleetRoster(props: {
  readonly label: string;
  readonly summary: string;
  readonly ships: readonly FleetRosterShip[];
  readonly testId?: string | undefined;
}): JSX.Element {
  const afloatCount = () => props.ships.filter((ship) => !ship.sunk).length;
  return (
    <div
      class={styles['roster']}
      role="region"
      aria-label={props.label}
      data-testid={props.testId}
      {...dataAttrs({ component: 'BattleshipFleetRoster' })}
    >
      <ul class={styles['ships']}>
        <For each={props.ships}>
          {(ship) => {
            const pips = () => Array.from({ length: ship.length }, (_, i) => i);
            return (
              <li
                class={styles['item']}
                data-ship={ship.id}
                data-sunk={String(ship.sunk)}
                title={ship.name}
              >
                <WarshipBadge
                  ship={ship.id}
                  state={ship.sunk ? 'sunk' : 'afloat'}
                  size="md"
                />
                <span class={styles['pips']} aria-hidden="true">
                  <For each={pips()}>
                    {(index) => (
                      <span
                        class={styles['pip']}
                        data-damaged={String(ship.sunk || index < ship.hits)}
                      />
                    )}
                  </For>
                </span>
              </li>
            );
          }}
        </For>
      </ul>
      <span
        class={styles['summary']}
        data-critical={String(afloatCount() <= 1)}
      >
        {props.summary}
      </span>
    </div>
  );
}
