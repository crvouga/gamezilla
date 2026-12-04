import { isSquare } from '@pkgs/chess-board-core-shared-ts/geometry';
import type {
  CellFeedback,
  Square,
} from '@pkgs/chess-board-core-shared-ts/types';

export function chessPuzzleCellFeedback(marks: {
  readonly wrong: string | null;
  readonly hint: string | null;
}): Partial<Record<Square, CellFeedback>> {
  const out: Partial<Record<Square, CellFeedback>> = {};
  if (marks.wrong !== null && isSquare(marks.wrong))
    out[marks.wrong] = { kind: 'cross' };
  if (marks.hint !== null && isSquare(marks.hint))
    out[marks.hint] = { kind: 'dot', corner: 'center' };
  return out;
}
