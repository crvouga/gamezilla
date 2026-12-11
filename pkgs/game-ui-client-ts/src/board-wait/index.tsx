import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import type { JSX } from '@solidjs/web';

export type BoardWaitProps = {
  /** The side of the square the board will fill (px). */
  size: number;
};

/**
 * `BoardWait` -- what a board slot shows until its position arrives.
 *
 * It fills the same square the board will, so what sits under the board
 * stays put when the position settles.
 */
export function BoardWait(props: BoardWaitProps): JSX.Element {
  return (
    <div
      class="box"
      style={{ width: `${props.size}px`, height: `${props.size}px` }}
      data-settles="together"
    >
      <LoadingState size="lg" />
    </div>
  );
}
