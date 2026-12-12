import { createBoardArrival } from '@pkgs/game-ui-client-ts/game-board-stage/board-presentation';
import { DiscStamp } from '@pkgs/game-ui-client-ts/game-tile/disc-art';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import styles from './disc-drop-board.module.css';
import type { DiscDropBoardProps } from './index';

export function DiscCell(props: {
  board: DiscDropBoardProps;
  column: number;
  row: number;
  target: number | null;
}): JSX.Element {
  const index = () => props.row * props.board.columns + props.column;
  const disc = () => props.board.cells[index()] ?? 0;
  const arrived = createBoardArrival(() => disc() !== 0);
  const distance = () => props.board.rows - props.row;
  return (
    <span
      class={styles['cell']}
      data-testid={`${props.board.testId}-cell-${index()}`}
      data-cell={index()}
      data-disc={disc()}
      data-arrived={(props.board.animated !== false && arrived()) || undefined}
      data-preview={String(props.target === index())}
      data-preview-disc={props.target === index() ? props.board.active : 0}
      data-winning={String(props.board.winning.includes(index()))}
      data-last={String(props.board.lastCell === index() && disc() !== 0)}
      style={{
        '--disc-distance': `calc(-${distance()} * (100% / 0.92 + 3 * var(--disc-gap)))`,
        '--disc-time': `calc(var(--ui-duration-slow) * ${Math.sqrt(distance() / props.board.rows)})`,
      }}
    >
      <span class={styles['disc']} aria-hidden="true">
        <Show when={disc() !== 0}>
          <svg viewBox="0 0 40 40" width="100%" height="100%">
            <title>{discMark(disc())}</title>
            <DiscStamp side={disc()} />
          </svg>
        </Show>
      </span>
    </span>
  );
}
function discMark(disc: number): string {
  return disc === 1 ? '●' : disc === 2 ? '◆' : '';
}

