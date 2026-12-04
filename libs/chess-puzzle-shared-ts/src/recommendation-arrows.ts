import type {
  BoardArrow,
  Square,
} from '@pkgs/chess-board-core-shared-ts/types';

const SQUARE_PATTERN = /^[a-h][1-8]$/;

export function isBoardSquare(v: unknown): v is Square {
  return typeof v === 'string' && SQUARE_PATTERN.test(v);
}

export const PUZZLE_SOLUTION_ARROW_ID = 'puzzle-solution';

type SolutionArg = {
  readonly from: string | null;
  readonly to: string;
} | null;

type SuggestionArg = {
  readonly by: string;
  readonly from: string;
  readonly to: string;
  readonly color: string;
};

function solutionArrows(solution: SolutionArg): readonly BoardArrow[] {
  if (solution === null || solution.from === null) return [];
  if (!isBoardSquare(solution.from) || !isBoardSquare(solution.to)) return [];
  return [
    { from: solution.from, to: solution.to, id: PUZZLE_SOLUTION_ARROW_ID },
  ];
}

function suggestionArrows(suggestion: SuggestionArg): readonly BoardArrow[] {
  if (!isBoardSquare(suggestion.from) || !isBoardSquare(suggestion.to))
    return [];
  return [
    {
      from: suggestion.from,
      to: suggestion.to,
      color: suggestion.color,
      id: `rec:${suggestion.by}`,
    },
  ];
}

export function chessPuzzleArrows(args: {
  readonly solution: SolutionArg;
  readonly suggestions: readonly SuggestionArg[];
}): readonly BoardArrow[] {
  return [
    ...solutionArrows(args.solution),
    ...args.suggestions.flatMap(suggestionArrows),
  ];
}
