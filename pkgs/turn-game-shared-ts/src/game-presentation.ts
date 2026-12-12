import type { GameCoach } from './game-coach';
import type { GameCues } from './game-cue';
import type { GameFrame } from './game-frame';
import type { GameSide } from './game-rules';
export type GameSimulationControls = {
  readonly paused: boolean;
  readonly stale: boolean;
  readonly sides: readonly GameSide[];
  readonly elsewhere?: readonly GameSide[];
  readonly claim?: () => void;
  readonly onInput: (side: GameSide, input: unknown) => void;
  readonly onRelease: () => void;
};
export type GameArrival = {
  readonly before: string;
  readonly after: string;
};
export type GameBoardProps = {
  readonly onBrowse?:
    | ((direction: 'back' | 'forward' | 'start' | 'end') => void)
    | undefined;
  readonly simulation?: GameSimulationControls | undefined;
  readonly position: string;
  /**
   * The action that reached `position`, as the game writes it, so a board
   * can mark the last move even when it opens part-way through a game;
   * `null` or absent before the first move or where it is not known.
   */
  readonly lastAction?: string | null | undefined;
  readonly orientation: GameSide;
  readonly interactive: boolean;
  readonly sound?: boolean | undefined;
  readonly syncKey: number;
  readonly onAction: (action: string) => void;
  readonly testId: string;
  /**
   * The viewer's own private setup, for a game whose sides prepare one;
   * `null` for anyone else (a watcher) and for every other game. A board
   * never receives another side's setup.
   */
  readonly setup: string | null;
  /**
   * The viewer's own hand, for a game whose authority deals hands; `null`
   * for a watcher and for every other game. A board never receives another
   * side's hand.
   */
  readonly hand: string | null;
  /**
   * In a game with private commitments: the sides that have committed in the
   * phase open now (everyone sees which, never what), and the viewer's own
   * commitment, `null` until they make one. Empty and `null` otherwise.
   */
  readonly committed: readonly GameSide[];
  readonly commitment: string | null;
  /**
   * A draw offered to the viewer waits for their answer. Their move still
   * declines it, so the board stays playable, but a board that prompts the
   * next move says the answer comes first rather than only to move.
   */
  readonly drawToAnswer?: boolean | undefined;
  readonly arrival?: GameArrival | null | undefined;
  /**
   * An action the coach points at on the board, as the game writes it;
   * `null` or absent when it points at none.
   */
  readonly suggested?: string | null | undefined;
};
export type GameSetupBoardProps = {
  /** The arrangement so far, as the game writes it; `''` before anything is placed. */
  readonly setup: string;
  readonly side: GameSide;
  /** A ready or chosen setup cannot change. */
  readonly locked: boolean;
  readonly onChange: (setup: string) => void;
  readonly testId: string;
};
export type PracticeLine = {
  readonly position: string;
  readonly actions: readonly string[];
  readonly title: string;
  readonly explanation: string;
};

export type GameStudyProps = {
  readonly position?: string | undefined;
  readonly exercises?: readonly PracticeLine[] | undefined;
  readonly onExit: () => void;
};

export type GamePresentation<View = unknown> = {
  readonly directBoard?: boolean | undefined;
  readonly Study?: (props: GameStudyProps) => View;
  readonly name: () => string;
  readonly goal?: () => string;
  readonly ruleReminder?: () => string;
  readonly coach?: () => Promise<GameCoach>;
  readonly canFlip: boolean;
  readonly id: string;
  readonly Board: (props: GameBoardProps) => View;
  readonly SetupBoard?: (props: GameSetupBoardProps) => View;
  readonly sideLabel: (side: GameSide) => string;
  readonly frame: GameFrame<View>;
  readonly endingDescription: (reason: string) => string | undefined;
  readonly rulesDrawDescription?: (position: string) => string | undefined;
  readonly timeoutDrawDescription?: (flagged: GameSide) => string;
  readonly endingLabel: (reason: string) => string;
  readonly refusalDescription?: (reason: string) => string | undefined;
  readonly moveHeading?: () => string;
  readonly cues: GameCues;
};
