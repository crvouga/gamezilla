export type PuzzleRecord = {
  readonly id: string;
  readonly position: string;
  readonly line: readonly string[];
  readonly rating: number;
  readonly ratingDeviation: number;
  readonly popularity: number;
  readonly plays: number;
  readonly themes: readonly string[];
};

export type PuzzleRecordVerdict =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string; readonly detail: string };

export type PuzzleMarks = {
  readonly from: string | null;
  readonly to: string;
};

export type PuzzleSourceEntry = {
  readonly record: PuzzleRecord;
  readonly url: string | null;
  readonly tags: readonly string[];
};

export type PuzzleCatalogueSource = {
  readonly key: string;
  readonly name: string;
  readonly acceptsHeader: (columns: readonly string[]) => boolean;
  readonly read: (
    record: Readonly<Record<string, string>>
  ) => PuzzleSourceEntry | null;
};

export type PuzzlesCapability = {
  readonly lineMode?: 'opponent-replies' | 'solver-only';
  readonly namespace: string;
  readonly content: {
    readonly validate: (record: PuzzleRecord) => PuzzleRecordVerdict;
    readonly positionKey?: (record: PuzzleRecord) => string;
  };
  readonly judge?: {
    readonly canonical?: (position: string, action: string) => string;
    readonly samePosition?: (a: string, b: string) => boolean;
  };
  readonly marks: (position: string, action: string) => PuzzleMarks | null;
  readonly isCell: (cell: string) => boolean;
  readonly source?: PuzzleCatalogueSource;
};

export function puzzleLineLayout(
  puzzles: Pick<PuzzlesCapability, 'lineMode'>
): { readonly start: 0 | 1; readonly solverStep: 1 | 2 } {
  if (puzzles.lineMode === 'solver-only') return { start: 0, solverStep: 1 };
  if (puzzles.lineMode === undefined || puzzles.lineMode === 'opponent-replies')
    return { start: 1, solverStep: 2 };
  throw new Error('Puzzle lineMode must be opponent-replies or solver-only');
}
