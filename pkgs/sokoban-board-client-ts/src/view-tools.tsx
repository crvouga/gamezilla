import { Button } from '@pkgs/ui-root-client-ts/button';
import { Maximize2Icon, Minimize2Icon } from '@pkgs/ui-root-client-ts/icons';
import type { JSX } from '@solidjs/web';
import styles from './warehouse.module.css';

const VIEW_SWITCH_SHORTCUTS = ['v'] as const;

/** What stands under the board: how much of it shows, then the move pad. */
export function WarehouseControls(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return <div class={styles['controls']}>{props.children}</div>;
}

/** The move pad, in the middle and a thumb wide. */
export function WarehousePad(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return <div class={styles['pad']}>{props.children}</div>;
}

/** One line of view tools; it keeps its height so the board never moves. */
export function WarehouseViewRow(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return <div class={styles['view']}>{props.children}</div>;
}

/** Switches between the whole warehouse and a close view of the worker. */
export function WarehouseViewSwitch(props: {
  label: string;
  closer: boolean;
  onSwitch: () => void;
}): JSX.Element {
  return (
    <div class={styles['switch']}>
      <Button
        title={props.label}
        icon={props.closer ? Minimize2Icon : Maximize2Icon}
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

/** One line of text beside the view switch. */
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
