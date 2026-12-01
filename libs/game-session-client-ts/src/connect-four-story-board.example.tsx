import { DiscDropBoard } from '@pkgs/game-board-ui-client-ts/disc-drop-board';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';

const COLUMNS = 7;
const ROWS = 6;

type Cell = 0 | 1 | 2;

function dropAll(moves: readonly number[]): {
  readonly cells: readonly Cell[];
  readonly last: number | undefined;
} {
  const cells: Cell[] = Array.from({ length: COLUMNS * ROWS }, () => 0);
  let last: number | undefined;
  moves.forEach((column, index) => {
    for (let row = 0; row < ROWS; row += 1) {
      const cell = row * COLUMNS + column;
      if (cells[cell] !== 0) continue;
      cells[cell] = index % 2 === 0 ? 1 : 2;
      last = cell;
      return;
    }
  });
  return { cells, last };
}

export function ConnectFourStoryBoard(props: {
  readonly moves: readonly number[];
  readonly interactive?: boolean | undefined;
  readonly prompt?: string | undefined;
  readonly onDrop?: ((column: number) => void) | undefined;
  readonly winning?: readonly number[] | undefined;
}): JSX.Element {
  const board = createMemo(() => dropAll(props.moves));
  const turn = (): 1 | 2 => (props.moves.length % 2 === 0 ? 1 : 2);
  return (
    <DiscDropBoard
      testId="game-session-board"
      columnTestId={(column) => `game-session-board-column-${column + 1}`}
      cells={board().cells}
      columns={COLUMNS}
      rows={ROWS}
      active={turn()}
      winning={props.winning ?? []}
      lastCell={board().last}
      interactive={props.interactive === true && props.winning === undefined}
      label="Connect Four board, seven columns and six rows"
      prompt={
        props.winning !== undefined
          ? ''
          : props.interactive === true
            ? (props.prompt ?? 'Pick a column to drop your disc')
            : ''
      }
      previewPrompt={(column) => `Drop in column ${column + 1}`}
      cellLabel={(column, row, disc) => {
        const identity =
          disc === 1 ? 'Red circle' : disc === 2 ? 'Yellow diamond' : 'Empty';
        return `Column ${column + 1}, row ${row + 1}: ${identity}`;
      }}
      columnLabel={(column, occupied, full) =>
        full
          ? `Column ${column + 1}, full`
          : `Column ${column + 1}, ${occupied} of 6 occupied`
      }
      onDrop={(column) => props.onDrop?.(column)}
    />
  );
}
