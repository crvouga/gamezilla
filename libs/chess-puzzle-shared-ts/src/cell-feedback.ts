import type {
  CellFeedback,
  Square,
} from '@pkgs/chess-board-core-shared-ts/types';

export function chessPuzzleCellFeedback(marks: {
  readonly wrong: string | null;
  readonly hint: string | null;
}): Partial<Record<Square, CellFeedback>> {
  const out: Partial<Record<Square, CellFeedback>> = {};
  if (marks.wrong !== null) out[marks.wrong as Square] = { kind: 'cross' };
  if (marks.hint !== null)
    out[marks.hint as Square] = { kind: 'dot', corner: 'center' };
  return out;
}
