import { chessPuzzleCellFeedback } from '@libs/chess-puzzle-shared-ts/cell-feedback';
import { isSquare } from '@pkgs/chess-rules-shared-ts/squares';

export function puzzleBoardFeedback(
  marks: Parameters<typeof chessPuzzleCellFeedback>[0] & {
    readonly solution?: {
      readonly from: string | null;
      readonly to: string | null;
    } | null;
  }
): ReturnType<typeof chessPuzzleCellFeedback> {
  const feedback = chessPuzzleCellFeedback(marks);
  for (const mark of Object.values(feedback)) {
    if (mark?.kind === 'dot') {
      mark.shape = 'outline';
      mark.label = 'Hint: move this piece';
    }
  }
  const { from, to } = marks.solution ?? { from: null, to: null };
  if (from && to && isSquare(from) && isSquare(to)) {
    feedback[from] = {
      kind: 'dot',
      shape: 'outline',
      label: `Solution: move from ${from} to ${to}`,
    };
    feedback[to] = {
      kind: 'dot',
      shape: 'outline',
      label: `Solution destination: ${to}`,
    };
  }
  return feedback;
}
