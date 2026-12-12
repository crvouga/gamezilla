import type { JSX } from '@solidjs/web';
import styles from './disc-drop-board.module.css';

type Win = {
  winning: readonly number[];
  rows: number;
  columns: number;
};

// A single move can complete multiple lines. Only bridge complete runs,
// never unrelated neighbors in the union of the winning cells.
function winningPath({ winning, rows, columns }: Win): string {
  const cells = new Set(winning);
  const segments: string[] = [];
  for (const index of winning) {
    const x = index % columns;
    const y = Math.floor(index / columns);
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ] as const) {
      const end = x + 3 * dx;
      const top = y + 3 * dy;
      if (end >= columns || top < 0 || top >= rows) continue;
      const step = dx + dy * columns;
      if ([1, 2, 3].every((n) => cells.has(index + n * step))) {
        segments.push(`M${x + 0.5} ${rows - y - 0.5}l${3 * dx} ${-3 * dy}`);
      }
    }
  }
  return segments.join(' ');
}

export function WinningLine(props: Win): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      class={styles['line']}
      viewBox={`0 0 ${props.columns} ${props.rows}`}
      preserveAspectRatio="none"
    >
      <path
        d={winningPath(props)}
        stroke="currentColor"
        stroke-width=".14"
        fill="none"
      />
    </svg>
  );
}
