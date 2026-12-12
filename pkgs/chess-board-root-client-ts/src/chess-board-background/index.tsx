import checker from '@pkgs/game-board-ui-client-ts/checker-plane.module.css';
import type { JSX } from '@solidjs/web';

import styles from '../chess-board/chess-board.module.css';

/**
 * Single 8×8 checker plane using CSS custom properties (not 64 color rects).
 */
export function ChessBoardBackground(): JSX.Element {
  return (
    <div
      class={`${styles['background']} ${checker['plane']}`}
      aria-hidden="true"
    />
  );
}
