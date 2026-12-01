import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import styles from './pad-playfield.module.css';

export type PadPlayfieldProps = {
  /** The board; it fills the room this gives it, its tiles square and centred. */
  readonly board: JSX.Element;
  /** The controls: a pad and whatever sits with it. */
  readonly controls: JSX.Element;
  readonly testId?: string | undefined;
};

/**
 * `PadPlayfield` -- a board with its pad. Where the room is narrow the pad
 * sits under the board in the thumb zone; where it is wide the board takes
 * the room and the pad waits beside it. The room is its own container, so
 * the layout follows the space it is given, not the window.
 */
export function PadPlayfield(props: PadPlayfieldProps): JSX.Element {
  return (
    <div
      class={styles['host']}
      data-testid={props.testId}
      {...dataAttrs({ component: 'PadPlayfield' })}
    >
      <div class={styles['playfield']}>
        <div class={styles['board']} data-playfield-slot="board">
          {props.board}
        </div>
        <div class={styles['controls']} data-playfield-slot="controls">
          {props.controls}
        </div>
      </div>
    </div>
  );
}
