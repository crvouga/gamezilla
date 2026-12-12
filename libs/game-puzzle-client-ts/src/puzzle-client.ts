import type { PuzzleCompletion } from '@libs/game-puzzle-shared-ts/completion';
import type { HintStage } from '@libs/game-puzzle-shared-ts/hint-stage';
import type { SolveStatus } from '@libs/game-puzzle-shared-ts/solve-status';
import type { CoachMood } from '@pkgs/turn-game-shared-ts/game-coach';
import type {
  GameBoardProps,
  GameStudyProps,
} from '@pkgs/turn-game-shared-ts/game-presentation';
import type { PuzzleMarks } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import type { Accessor } from 'solid-js';
import type { CatalogueLoadCopy } from './catalogue-load-client';

export type PuzzleBoardMarks = {
  readonly wrong: string | null;
  readonly hint: string | null;
  readonly solution: PuzzleMarks | null;
};

export type PuzzleSuggestion = {
  readonly by: string;
  readonly from: string;
  readonly to: string;
  readonly color: string;
};

export type PuzzleBoardProps = GameBoardProps & {
  readonly size: number;
  /** Solving (moves, marks, suggestions) or reviewing a line (read-only). */
  readonly mode: 'play' | 'review';
  /** In review: whether this position change slides (one step) or snaps. */
  readonly animated: boolean;
  /**
   * How long one move's slide takes, in ms (the platform stages the line's
   * moves to it); `null` for the board's own pace.
   */
  readonly moveMs: number | null;
  readonly marks: PuzzleBoardMarks;
  readonly suggestions: readonly PuzzleSuggestion[];
  /**
   * The line's action that led to the position shown (the setup move, the
   * opponent's reply), for the board to mark where it came from and went;
   * absent or null when there is none to mark.
   */
  readonly lastAction?: string | null | undefined;
};

export type PuzzleAttempt = {
  readonly puzzleId: Accessor<string>;
  readonly status: Accessor<SolveStatus>;
  readonly line: Accessor<string>;
  readonly solveIdx: Accessor<number>;
  readonly layoutKey: Accessor<number>;
  readonly position: Accessor<string | null>;
  readonly solverSide: Accessor<GameSide>;
  readonly hintStage: Accessor<HintStage>;
  readonly hintFrom: Accessor<string | null>;
  readonly hintTo: Accessor<string | null>;
  readonly nextAction: Accessor<string | null>;
  readonly wrongAction: Accessor<string | null>;
  readonly interactive: Accessor<boolean>;
  readonly opponentReplying: Accessor<boolean>;
  readonly viewingHistory: Accessor<boolean>;
  readonly spectating: Accessor<boolean>;
  readonly leadsPuzzle: Accessor<boolean>;
  readonly statusKind: Accessor<string>;
  readonly clockElapsedMs: Accessor<number | null>;
  readonly rating: Accessor<number>;
  readonly themes: Accessor<readonly string[]>;
  readonly suggestionsProbe: Accessor<string>;
  readonly completion: Accessor<PuzzleCompletion | null>;
};

export type PuzzleCoachLine = {
  readonly kind: string;
  readonly mood: CoachMood;
  readonly purpose: string;
  readonly puzzleId: string;
  readonly positionKey: string;
  readonly text: string;
};

export type PuzzleFeedback = {
  readonly onCorrectMove: () => void;
  readonly onWrongMove: () => void;
  readonly onSolved: () => void;
  readonly onRatingComplete: (delta: number) => void;
};

export type GamePuzzlesClient = {
  readonly directBoard?: boolean | undefined;
  readonly Study?: (props: GameStudyProps) => JSX.Element;
  readonly boardSizing?: 'fit' | 'width' | undefined;
  readonly Board: (props: PuzzleBoardProps) => JSX.Element;
  readonly coach?: (attempt: PuzzleAttempt) => PuzzleCoachLine | null;
  readonly Companion?: (props: {
    readonly attempt: PuzzleAttempt;
  }) => JSX.Element;
  readonly themes?: {
    readonly choices: readonly string[];
    readonly label: (theme: string) => string;
  };
  readonly notation?: {
    readonly choices: readonly string[];
    readonly format: (label: string, notation: string) => string;
    readonly moveNumber?: (before: string, plyIndex: number) => string | null;
  };
  readonly catalogue?: CatalogueLoadCopy;
};
