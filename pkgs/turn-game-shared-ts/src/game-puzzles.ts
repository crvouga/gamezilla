/**
 * Puzzles: a position from a game and the line that solves it, played
 * with the line's own replies when it has an opponent. The platform owns the whole lifecycle —
 * the catalogue, choosing the next puzzle, setting it up, judging each
 * move, hints, the solution, ratings, statistics and watchers — over the
 * game's `GameRules`. A game supplies only what its positions and actions
 * alone can say: whether a stored record is one of its puzzles, which
 * spellings of an action are the same move, which positions are the same,
 * and the board cells an action names.
 *
 * Positions and actions stay opaque strings. A puzzle's line is stored as
 * its actions joined by single spaces, so a puzzle action never contains
 * whitespace.
 */

/** One stored puzzle, as the game's positions and actions spell it. */
export type PuzzleRecord = {
  /** `<namespace><local id>`: the catalogue's key. */
  readonly id: string;
  /** The supplied position, before any opponent setup or solver move. */
  readonly position: string;
  /**
   * In opponent-replies mode, `line[0]` is setup; the solver plays
   * `line[1]`, the opponent answers `line[2]`, and so on. In solver-only
   * mode every entry is a solver move, beginning with `line[0]`.
   */
  readonly line: readonly string[];
  readonly rating: number;
  readonly ratingDeviation: number;
  readonly popularity: number;
  readonly plays: number;
  readonly themes: readonly string[];
};

/** Whether the game accepts a stored record as one of its puzzles. */
export type PuzzleRecordVerdict =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string; readonly detail: string };

/** The cells an action names on the game's board: a hint, a wrong move. */
export type PuzzleMarks = {
  /** Where the action starts; `null` for an action placed on one cell. */
  readonly from: string | null;
  readonly to: string;
};

/** One puzzle a catalogue file names, with where it came from. */
export type PuzzleSourceEntry = {
  readonly record: PuzzleRecord;
  /** The source game's link, stored beside the puzzle. */
  readonly url: string | null;
  /** The source's own tags (openings), stored beside the puzzle. */
  readonly tags: readonly string[];
};

/**
 * A file of puzzles an administrator loads into the game's catalogue: a CSV
 * whose first record names its columns. The platform reads, uploads, saves,
 * loads, stops and reports it; the game says only whether a header is its
 * file's and what one record of it means.
 */
export type PuzzleCatalogueSource = {
  /**
   * The saved file's folder in shared storage and its address on the
   * loader's routes (`[a-z0-9-]+`). Stored: never renamed.
   */
  readonly key: string;
  /** How the file is called mid-sentence, in what the loader reports ("Lichess file"). */
  readonly name: string;
  /** Whether `columns`, the file's first record, is this source's header. */
  readonly acceptsHeader: (columns: readonly string[]) => boolean;
  /** One record, by column, as the game's puzzle; `null` when broken. */
  readonly read: (
    record: Readonly<Record<string, string>>
  ) => PuzzleSourceEntry | null;
};

/** What a game supplies to be offered puzzles. */
export type PuzzlesCapability = {
  /**
   * With opponent replies (the default), line[0] is setup and odd entries
   * are solver moves. In solver-only lines every entry is a solver move:
   * play starts at the supplied position, with no automatic action.
   */
  readonly lineMode?: 'opponent-replies' | 'solver-only';
  /**
   * The game's share of the puzzle catalogue, its puzzle profiles and its
   * feed settings (`<id>/`); only the platform's durable game keeps `''`.
   */
  readonly namespace: string;
  readonly content: {
    /** Whether `record` is a well-formed, playable puzzle of this game. */
    readonly validate: (record: PuzzleRecord) => PuzzleRecordVerdict;
    /** The catalogue's duplicate key; the position and line verbatim when absent. */
    readonly positionKey?: (record: PuzzleRecord) => string;
  };
  readonly judge?: {
    /**
     * The one spelling of `action` in `position` that the game's rules
     * accept (chess: castling entered as king-onto-rook); `action` itself
     * when absent. A puzzle move and the line's move are the same move
     * exactly when their canonical spellings are equal.
     */
    readonly canonical?: (position: string, action: string) => string;
    /**
     * Whether two positions are the same for the puzzle (chess: ignoring
     * the move clocks), so a transposed pair of solver moves still
     * follows the line; string equality when absent.
     */
    readonly samePosition?: (a: string, b: string) => boolean;
  };
  /** The cells `action` names in `position`; `null` when it names none. */
  readonly marks: (position: string, action: string) => PuzzleMarks | null;
  /** Whether `cell` is a cell of the board (a watcher's suggestion names two). */
  readonly isCell: (cell: string) => boolean;
  /** The file administrators load the catalogue from; none when absent. */
  readonly source?: PuzzleCatalogueSource;
};

/** Counts of recorded actions, never inferred from a game's position syntax. */
export function puzzleLineLayout(
  puzzles: Pick<PuzzlesCapability, 'lineMode'>
): { readonly start: 0 | 1; readonly solverStep: 1 | 2 } {
  if (puzzles.lineMode === 'solver-only') return { start: 0, solverStep: 1 };
  if (puzzles.lineMode === undefined || puzzles.lineMode === 'opponent-replies')
    return { start: 1, solverStep: 2 };
  throw new Error('Puzzle lineMode must be opponent-replies or solver-only');
}
