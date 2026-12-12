import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import type { PlayMode } from '@libs/game-session-shared-ts/game-session-state';
import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import type { CoachReview } from './coach-review-view';
import type { FrameReviewHandlers } from './game-frame-moves-view';
import type { FrameConfirmOperation } from './game-frame-shell';
import type {
  FrameCoach,
  FrameConnection,
  FrameInvitee,
  FrameNext,
  FramePeople,
  FramePhase,
  FramePlay,
  FrameRecord,
  FrameResult,
  FrameSetup,
  FrameStatus,
  FrameTable,
} from './game-frame-view-types';
import type { GameSessionPlace } from './game-session-places';

export type GameFrameScreenData = FrameReviewHandlers & {
  readonly title: JSX.Element;
  /** How the game is won, in one sentence; absent before there is a game. */
  readonly goal?: string | undefined;
  readonly ruleReminder?: string | undefined;
  /**
   * Why a game of another game than the one opened is shown, while it is
   * unfinished: said on the lobby, and in the game menu while it is played.
   * Never on the board, whose notices are drawn over it.
   */
  readonly otherGame?: JSX.Element | undefined;
  /** Set when the person may not watch this space's games. */
  readonly denial?: DenialView | undefined;
  /** The game's stage: nobody navigates it. */
  readonly phase: FramePhase;
  /** The viewer's own seat; `null` while watching. */
  readonly viewerSide: GameSide | null;
  readonly watchers: number;
  readonly connection: FrameConnection;
  /** A refused choice, in words; `''` for none. */
  readonly error: string;
  /** The game's own engine stopped; the saved score is kept. */
  readonly stopped: boolean;
  /** Starts a stopped game again from its saved score. */
  readonly onReopen?: (() => void) | undefined;
  /** `null` with no game. */
  readonly status: FrameStatus | null;
  /** May create a game (before there is one). */
  readonly canCreate: boolean;
  /**
   * A game against bots can start from nothing in one press: the game asks
   * for no private setup, which its player arranges first.
   */
  readonly quickStart: boolean;
  readonly sides: readonly GameSide[];
  /**
   * The other people in the space, each one press from a game with them,
   * before any game; `null` when the viewer may not open a table and
   * invite to it.
   */
  readonly opponents: readonly FrameInvitee[] | null;
  /** While the game is set up. */
  readonly setup: FrameSetup | null;
  /** The seats around the board once the game is played. */
  readonly table: FrameTable;
  readonly play: FramePlay;
  /** Once the game is over. */
  readonly result: FrameResult | null;
  readonly next: FrameNext;
  readonly record: FrameRecord | null;
  /** The coach beside a game against a bot; absent where there is none. */
  readonly coach?: FrameCoach | null | undefined;
  /** The coach's review of a finished game; absent where there is none. */
  readonly coachReview?: CoachReview | null | undefined;
  /** The game's own board and its controls; the only part the game draws. */
  readonly board?: JSX.Element;
  readonly directBoard?: boolean | undefined;
  readonly canFlip?: boolean | undefined;
  /** The game's own private setup board, while the viewer arranges theirs. */
  readonly setupBoard?: JSX.Element;
  /** Public render state on the board stage, for automated observers. */
  readonly boardState?: Readonly<Record<string, string>> | undefined;
  /** The game's square fit (`GameFrame.boardFit`); absent for width alone. */
  readonly boardFit?: 'square' | undefined;
  /** Where the board sits on one column (`GameFrame.boardAlign`); absent: centred. */
  readonly boardAlign?: 'start' | undefined;
  /**
   * The board is its own workspace (`GameFrame.boardWorkspace`): the
   * fixed view holds its box like any board's but never narrows it.
   */
  readonly boardWorkspace?: boolean | undefined;
  readonly people?: FramePeople | undefined;
  /** Every choice about the game, as the room accepts it. */
  readonly onChoose: (input: GameSessionInput) => Promise<void>;
  readonly onReady: () => Promise<void>;
  /**
   * One press to a game against bots: creates the game when there is none
   * to start, makes its creator ready and starts it.
   */
  readonly onStartBots: () => Promise<void>;
  /**
   * One press to a game with a person of the space: opens a table and
   * invites them to its open seat.
   */
  readonly onChallenge: (person: string) => Promise<void>;
  readonly onRandomSetup: () => Promise<void>;
  /** Leave the game session for the space. */
  readonly onBack: () => void;
};

export type GameSessionScreenViewProps = GameFrameScreenData & {
  /**
   * The small screen shown, one of those the game's phase allows
   * (`GAME_SESSION_PLACES`). The container reconciles it with the phase;
   * a place the data cannot show falls back to the phase's home.
   */
  readonly place: GameSessionPlace;
  /** Show another of the phase's places. */
  readonly onOpen: (place: GameSessionPlace) => void;
  /** One step back, towards the phase's home. */
  readonly onClose: () => void;
};

export type FramePlaceProps = GameSessionScreenViewProps & {
  readonly mode: PlayMode;
  /** Ask to resign or cancel: confirmed over whichever place is shown. */
  readonly onConfirm: (operation: FrameConfirmOperation) => void;
};
