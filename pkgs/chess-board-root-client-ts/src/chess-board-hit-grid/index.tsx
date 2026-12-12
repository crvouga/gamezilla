import {
  indexFromSquare,
  isSquare,
} from '@pkgs/chess-board-core-shared-ts/geometry';
import { chessBoardSquareTestId } from '@pkgs/chess-board-core-shared-ts/probe';
import type {
  BoardOrientation,
  CellFeedback,
  FileChar,
  PieceType,
  Position,
  RankChar,
  Square,
} from '@pkgs/chess-board-core-shared-ts/types';
import { cellTransform } from '@pkgs/chess-board-root-shared-ts/board-units';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, For } from 'solid-js';
import styles from '../chess-board/chess-board.module.css';
import { ChessGrid, ChessSquare } from './chess-grid';

const FILES: readonly FileChar[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS: readonly RankChar[] = ['8', '7', '6', '5', '4', '3', '2', '1'];

const SQUARES_A8_TO_H1: readonly Square[] = RANKS.flatMap((r) =>
  FILES.map((f): Square => `${f}${r}`)
);

export type ChessBoardHitGridProps = {
  readonly boardTestId: string;
  readonly orientation: BoardOrientation;
  /** A square button took focus (tab, screen reader, roving focus). */
  readonly onSquareFocus: (square: Square) => void;
  readonly onSquareActivate: (square: Square) => void;
  readonly interactive: boolean;
  readonly browsing?: boolean;
  readonly cursor: Square;
  readonly position: Accessor<Position>;
  readonly selected: Accessor<Square | null>;
  readonly legalTargets: Accessor<readonly Square[]>;
  readonly cellFeedback: Accessor<
    Partial<Record<Square, CellFeedback>> | undefined
  >;
};

const PIECE_NAMES: Readonly<Record<PieceType, string>> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

function focusedSquare(target: EventTarget | null): Square | undefined {
  if (!(target instanceof HTMLElement)) return undefined;
  const square = target.dataset['square'];
  return square !== undefined && isSquare(square) ? square : undefined;
}

export function squareName(square: Square, position: Position): string {
  const piece = position[indexFromSquare(square)];
  return piece === null || piece === undefined
    ? `${square}, empty`
    : `${square}, ${piece.color === 'w' ? 'White' : 'Black'} ${PIECE_NAMES[piece.type]}`;
}

/** Expose each chess square as a focusable button with its position and piece for screen readers. */
export function ChessBoardHitGrid(props: ChessBoardHitGridProps): JSX.Element {
  const targets = createMemo(() => new Set(props.legalTargets()));
  return (
    <ChessGrid
      aria-label="Chess board squares"
      disabled={!props.interactive}
      onSquareActivate={(square) => props.onSquareActivate(square)}
      class={`box absolute inset-0 ${styles['grid']}`}
      onFocusIn={(e) => {
        const square = focusedSquare(e.target);
        if (square !== undefined) props.onSquareFocus(square);
      }}
    >
      <For each={SQUARES_A8_TO_H1}>
        {(square) => {
          const label = createMemo(() => {
            const name = squareName(square, props.position());
            if (props.browsing) {
              const left =
                square.charAt(0) < 'e' === (props.orientation === 'white');
              return name + (left ? ', Previous move' : ', Next move');
            }
            const feedback = props.cellFeedback()?.[square]?.label;
            return feedback === undefined ? name : `${name}, ${feedback}`;
          });
          const legal = createMemo(() => targets().has(square));
          const isCursor = createMemo(() => props.cursor === square);
          const isSelected = createMemo(() => props.selected() === square);
          return (
            <ChessSquare
              value={square}
              class={`${styles['cell']} ${styles['square']}`}
              style={{ transform: cellTransform(square, props.orientation) }}
              data-testid={chessBoardSquareTestId(props.boardTestId, square)}
              data-square={square}
              aria-label={`${label()}${legal() ? ', Legal destination' : ''}`}
              aria-pressed={isSelected() ? 'true' : 'false'}
              tabindex={isCursor() ? 0 : -1}
            />
          );
        }}
      </For>
    </ChessGrid>
  );
}
