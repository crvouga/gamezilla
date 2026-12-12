import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import styles from './warehouse.module.css';

export type Target = {
  index: number;
  label: string;
  kind: 'actor' | 'walk' | 'push' | 'join';
};

export function WarehouseTargets(props: {
  columns: number;
  rows: number;
  targets: readonly Target[];
  tap: (index: number) => void;
}) {
  const robotSlots = 2;
  const neighborSlots = 4;
  const slots = Array.from(
    { length: robotSlots + neighborSlots },
    (_, index) => () => props.targets[index]
  );
  return (
    <div data-board-layer="targets" class={styles['targets']}>
      <For each={slots}>
        {(target) => (
          <button
            type="button"
            aria-label={target()?.label}
            aria-hidden={target() ? 'false' : 'true'}
            tabindex={target() ? 0 : -1}
            data-target={target()?.kind}
            class={styles['target']}
            style={{
              transform:
                'translate(' +
                String(((target()?.index ?? 0) % props.columns) * 100) +
                '%, ' +
                String(
                  Math.floor((target()?.index ?? 0) / props.columns) * 100
                ) +
                '%)',
            }}
            onClick={(event) => {
              const action = target();
              if (action && event.detail === 0) props.tap(action.index);
            }}
          />
        )}
      </For>
    </div>
  );
}

export function WarehouseChip(props: {
  children: JSX.Element;
  testId: string;
  crates: number;
  goals: number;
}): JSX.Element {
  return (
    <p
      class={`text textCaption ${styles['chip']}`}
      data-testid={props.testId}
      data-crates={String(props.crates)}
      data-goals={String(props.goals)}
    >
      {props.children}
    </p>
  );
}
