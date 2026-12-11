import type { PuzzleCompletion } from '@libs/game-puzzle-shared-ts/completion';
import type { PuzzleFeedConfig } from '@libs/game-puzzle-shared-ts/feed-config';
import type { HintStage } from '@libs/game-puzzle-shared-ts/hint-stage';
import type { PuzzleHistoryPly } from '@libs/game-puzzle-shared-ts/move-history';
import type { SolveStatus } from '@libs/game-puzzle-shared-ts/solve-status';
import type { PuzzleStatusKind } from '@libs/game-puzzle-shared-ts/status-kind';
import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import type { CoachMood } from '@pkgs/turn-game-shared-ts/game-coach';
import type { SpeakingAvatarSpeaker } from '@pkgs/ui-root-client-ts/speaking-avatar';
import type { JSX } from '@solidjs/web';
import type { Accessor } from 'solid-js';
import type { PuzzleMoveNavProps } from './puzzle-move-history-nav';
import type { PuzzlePlayPlace, PuzzlePlayStage } from './puzzle-play-places';
import type { PuzzleMoveWriting } from './use-puzzle-notation';

export type PuzzlePlayCoach = {
  readonly message: string;
  readonly mood?: CoachMood | undefined;
  readonly contextKey?: string | undefined;
  readonly handles?:
    | {
        readonly observation: string;
        readonly purpose: string;
        readonly puzzleId: string;
      }
    | undefined;
};

export type PuzzleShownRatingChange = 'unrated' | number | null;

export type PuzzleLineModel = {
  readonly plies: readonly PuzzleHistoryPly[];
  readonly selectedSolveIdx: number;
  readonly interactive: boolean;
  readonly awaiting: boolean;
  readonly writing: PuzzleMoveWriting;
  readonly nav: PuzzleMoveNavProps;
  readonly onSeek: (solveIdx: number) => void;
};

export type PuzzleFeedSettingsStatus = 'locked' | 'loading' | 'ready';

export type PuzzleFeedThemes = {
  readonly choices: readonly string[];
  readonly label: (theme: string) => string;
};

export type PuzzleFeedSettingsModel = {
  readonly status: PuzzleFeedSettingsStatus;
  readonly denial?: DenialView | undefined;
  readonly saved: PuzzleFeedConfig;
  readonly savedReady: boolean;
  readonly savedTarget: number;
  readonly draft: PuzzleFeedConfig;
  readonly draftTarget: number;
  readonly profileRating: number;
  readonly matched: number;
  readonly total: number;
  readonly themes: PuzzleFeedThemes | null;
  readonly onChange: (patch: Partial<PuzzleFeedConfig>) => void;
  readonly onDone: () => void;
};

export type PuzzleShareModel = {
  readonly onShare: () => void;
};

export type PuzzleResultModel = {
  readonly completion: PuzzleCompletion | null;
  readonly displayRating: number;
  readonly provisional: boolean;
  readonly puzzleRating: number;
  readonly themes: readonly string[];
};

export type PuzzleStageScreenViewProps = {
  /** Where the feed stands (`puzzlePlayStageOf`). */
  readonly stage: PuzzlePlayStage;
  /** The small screen shown, one the stage allows. */
  readonly place: PuzzlePlayPlace;
  readonly onOpen: (place: PuzzlePlayPlace) => void;
  /** One step back, to the place behind this one. */
  readonly onBack: () => void;
  /** Opt-in width-driven board, with coaching and help after it on phones. */
  readonly boardSizing?: 'fit' | 'width' | undefined;
  readonly statusKind: PuzzleStatusKind;
  /** The solver's side as the game names it, once a position is shown. */
  readonly solverSide?: string | null | undefined;
  /**
   * The solver's last move was right and the line goes on: the turn pill
   * takes the success colour ("Correct · White to move").
   */
  readonly correct?: boolean | undefined;
  readonly coach: PuzzlePlayCoach;
  /** The coach's words are still being chosen. */
  readonly coachResolving?: boolean | undefined;
  /** Reads the coach's line aloud; silent without. */
  readonly speaker?: SpeakingAvatarSpeaker | undefined;
  /** Elapsed solve time; null hides the clock. */
  readonly elapsedMs: number | null;
  /** Watching someone else solve: the board and the status line only. */
  readonly spectator: boolean;
  /** Rated puzzles left today; empty when unlimited. */
  readonly allowanceLabel: string;
  readonly ratingChange: PuzzleShownRatingChange;
  /** Who suggested which move, while spectators suggest. */
  readonly legend?: JSX.Element;
  /** The game's board at `size` px, on the board's screens. */
  readonly board?: ((size: Accessor<number>) => JSX.Element) | undefined;
  readonly line: PuzzleLineModel;
  readonly status: SolveStatus;
  readonly hintStage: HintStage;
  /** The board shows an earlier move than the latest. */
  readonly canGoForward: boolean;
  readonly onHint: () => void;
  readonly onSolution: () => void;
  readonly onRetry: () => void;
  readonly onSkip: () => void;
  readonly onNext: () => void;
  /** The rated limit's resolved denial, for `limited`. */
  readonly denial?: DenialView | undefined;
  /** Drop history and theme filters so every synced puzzle is eligible. */
  readonly onIncludeAllPuzzles: () => void;
  readonly feed: PuzzleFeedSettingsModel;
  readonly result: PuzzleResultModel;
  /** Null while there is no puzzle to share. */
  readonly share: PuzzleShareModel | null;
  /** A refused change, said on every screen of the template. */
  readonly notices?: JSX.Element;
  /** Test-only pick probe (hidden). */
  readonly probe?: JSX.Element;
  /** Live regions and probes beside whichever screen shows. */
  readonly overlay?: JSX.Element;
};
