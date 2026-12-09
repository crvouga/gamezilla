import { Button } from '@pkgs/ui-root-client-ts/button';
import type { JSX } from '@solidjs/web';
import styles from './warehouse.module.css';

const VIEW_SWITCH_SHORTCUTS = ['v'] as const;

/** Switches between the whole warehouse and a close view, over the board's corner. */
export function WarehouseViewSwitch(props: {
  label: string;
  onSwitch: () => void;
}): JSX.Element {
  return (
    <div class={styles['switch']}>
      <Button
        title={props.label}
        onClick={props.onSwitch}
        intent="neutral"
        variant="outline"
        size="sm"
        keyHint="V"
        shortcuts={VIEW_SWITCH_SHORTCUTS}
      />
    </div>
  );
}

/** One line over the board's lower corner; it takes no room of its own. */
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
