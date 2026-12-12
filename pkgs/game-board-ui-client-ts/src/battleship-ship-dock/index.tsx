import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { radioGroup } from '@ui-sdk/core/radio';
import { usePrimitive } from '@ui-sdk/solid/primitive';
import { createUniqueId, For } from 'solid-js';
import { type BattleshipShipClass, WarshipBadge } from '../battleship-ships';
import styles from './battleship-ship-dock.module.css';

export type BattleshipDockShip = {
  readonly id: BattleshipShipClass;
  readonly name: string;
  readonly detail: string;
  readonly placed: boolean;

  readonly testId?: string | undefined;
};

type DockInput = {
  readonly value: string;
  readonly orientation?: string;
  readonly onRepeat?: () => void;
  readonly onChange: (ship: string) => void;
  readonly disabled?: boolean | undefined;
};

function createDock(props: DockInput, name: string) {
  const cue = useUiCue();
  function choose(next: string | null) {
    if (next === null || props.disabled || props.value === next) return;
    cue('choose');
    props.onChange(next);
  }
  const dock = usePrimitive(radioGroup, () => ({
    name,
    disabled: props.disabled === true,
    value: props.value,
    onValueChange: choose,
  }));
  return { dock, choose };
}

/**
 * The five ships of a fleet in one row under the board: the one being placed
 * is lit, and a ship already at sea is dimmed and says where it lies.
 */
export function BattleshipShipDock(
  props: DockInput & {
    readonly label: string;
    readonly ships: readonly BattleshipDockShip[];
  }
): JSX.Element {
  const name = createUniqueId();
  const { dock, choose } = createDock(props, name);
  return (
    <fieldset
      {...dock.slot('group')}
      aria-label={props.label}
      class={styles['dock']}
      disabled={props.disabled}
      {...dataAttrs({ component: 'BattleshipShipDock' })}
    >
      <For each={props.ships}>
        {(ship) => (
          <label
            class={styles['berth']}
            data-selected={String(props.value === ship.id)}
            data-placed={String(ship.placed)}
          >
            <input
              {...dock.slot('root', () => ({ value: ship.id }))}
              aria-checked={undefined}
              data-orientation={
                props.value === ship.id ? props.orientation : undefined
              }
              onClick={() => {
                if (props.disabled) return;
                if (props.value === ship.id) props.onRepeat?.();
                else choose(ship.id);
              }}
              class={styles['input']}
              type="radio"
              name={name}
              value={ship.id}
              checked={props.value === ship.id}
              data-testid={ship.testId}
              {...dataAttrs({
                component: 'BattleshipBerth',
                selected: String(props.value === ship.id),
              })}
            />
            <span class={styles['ship']}>
              <WarshipBadge ship={ship.id} size="sm" />
            </span>
            <span class={styles['name']}>{ship.name}</span>
            <span class={styles['detail']}>{ship.detail}</span>
          </label>
        )}
      </For>
    </fieldset>
  );
}
