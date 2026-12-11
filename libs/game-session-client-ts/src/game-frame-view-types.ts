import type { CoachLineProps } from '@pkgs/game-coach-client-ts/coach-line';
import type { GameActionItem } from '@pkgs/game-ui-client-ts/game-action-bar';
import type {
  GamePlayerState,
  GameSeatStat,
} from '@pkgs/game-ui-client-ts/game-player-parts';
import type { GameSeatLook } from '@pkgs/game-ui-client-ts/game-seat-swatch';
import type {
  GameTurnPillEmphasis,
  GameTurnPillTone,
} from '@pkgs/game-ui-client-ts/game-turn-pill';
import type {
  GameFrameCompactInset,
  GameFrameSeatLayout,
  GameOptionGroup,
  GameOutlineStep,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type {
  BotDifficulty,
  GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { AvatarSizeName } from '@pkgs/ui-root-client-ts/avatar';
import type { JSX } from '@solidjs/web';
import type { FrameStartReason } from './game-frame-start-reason';

export type FramePhase =
  | 'none'
  | 'configuring'
  | 'active'
  | 'completed'
  | 'cancelled';

export type FrameHolder =
  | { readonly kind: 'person' | 'invitation'; readonly person: string }
  | { readonly kind: 'bot'; readonly level?: BotDifficulty | undefined }
  | { readonly kind: 'local' | 'open' | 'closed' };

export type FramePeople = {
  readonly name?: ((person: string, bold?: boolean) => JSX.Element) | undefined;
  readonly avatar?:
    | ((person: string, size: AvatarSizeName) => JSX.Element)
    | undefined;
};

export type FrameClock = { readonly value: string; readonly active: boolean };

export type FrameSeat = {
  readonly side: GameSide;
  readonly sideLabel: string;
  readonly holder: FrameHolder;
  readonly plainName: string;
  readonly swatch: GameSeatLook;
  readonly clock: FrameClock | null;
};

export type FramePlaySeat = FrameSeat & {
  readonly stat: GameSeatStat | null;
  readonly state: GamePlayerState | null;
  readonly standIn: boolean;
  readonly committed: boolean;
  readonly choosing: boolean;
  readonly facts: readonly string[];
  readonly deciding: boolean;
  readonly reclaim: boolean;
  readonly onPress?: (() => void) | undefined;
};

export type FrameTable = {
  readonly shape: 'strip' | 'rail' | 'none' | 'board';
  readonly seatLayout?: GameFrameSeatLayout | undefined;
  readonly compactInset?: GameFrameCompactInset | undefined;
  readonly named?: boolean | undefined;
  readonly near: FramePlaySeat | null;
  readonly others: readonly FramePlaySeat[];
};

export type FrameInvitee = {
  readonly person: string;
  readonly plainName: string;
  readonly disabled: boolean;
};

export type FrameSeatChoices = {
  readonly localPlayers: boolean;
  readonly bots: boolean;
  readonly difficulties: readonly BotDifficulty[];
  readonly difficulty: BotDifficulty | undefined;
  readonly invitees: readonly FrameInvitee[] | null;
};

export type FrameInvitation = {
  readonly mine: boolean;
  readonly inviter: string;
  readonly inviterName: string;
  readonly canAnswer: boolean;
  readonly canRevoke: boolean;
};

export type FrameSetupSeat = FrameSeat & {
  readonly host: boolean;
  readonly visiting: boolean;
  readonly own: boolean;
  readonly ready: boolean;
  readonly invitation: FrameInvitation | null;
  readonly canSit: boolean;
  readonly canLeave: boolean;
  readonly choices: FrameSeatChoices | null;
};

export type FrameOptions = {
  readonly players: {
    readonly count: number;
    readonly min: number;
    readonly max: number;
  } | null;
  readonly groups: readonly GameOptionGroup[];
  readonly position: string;
  readonly editable: boolean;
  readonly clock: {
    readonly minutes: number;
    readonly increment: number;
  } | null;
};

export type FrameStart = {
  readonly reason: FrameStartReason | null;
  readonly hostStarts: boolean;
  readonly readiness: {
    readonly ready: boolean;
    readonly blocked: boolean;
  } | null;
  readonly canStart: boolean;
};

export type FrameSetup = {
  readonly viewerNotice: string | null;
  readonly takeSeat: GameSide | null;
  readonly seats: readonly FrameSetupSeat[];
  readonly privateSetup: {
    readonly complete: boolean;
    readonly locked: boolean;
  } | null;
  readonly options: FrameOptions | null;
  readonly start: FrameStart;
};

export type FrameStatus = {
  readonly lineup: string;
  readonly description: string;
  readonly plainTurn: boolean;
  readonly emphasis: GameTurnPillEmphasis;
  readonly tone: GameTurnPillTone;
  readonly sending: boolean;
  readonly minutes: number;
  readonly increment: number;
  readonly target?: string | undefined;
};

export type FrameConnection = 'online' | 'offline-local' | 'needed' | 'waiting';

export type FramePlay = {
  readonly drawOffered: boolean;
  readonly drawOfferer?: {
    readonly person: string;
    readonly plainName: string;
  } | null;
  readonly away: {
    readonly person: string;
    readonly plainName: string;
    readonly twoSided: boolean;
  } | null;
  readonly offerAgainLater: boolean;
  readonly canOfferDraw: boolean;
  readonly canAnswerDraw: boolean;
  readonly canClaimWin: boolean;
  readonly canResign: boolean;
  readonly heldOfferDraw: boolean;
  readonly heldResign: boolean;
  readonly canCancel: boolean;
  readonly boardActions: readonly GameActionItem[];
  readonly leadingBoardActions: readonly GameActionItem[];
  readonly sessionActions: readonly GameActionItem[];
};

export type FrameCoach = {
  readonly on: boolean;
  readonly line: Pick<
    CoachLineProps,
    'message' | 'contextKey' | 'move' | 'mood' | 'thinking'
  >;
  readonly canHint: boolean;
  readonly onHint: () => void;
  readonly onToggle: () => void;
};

export type FrameStanding = {
  readonly id: GameSide;
  readonly place: number;
  readonly name: string;
  readonly holder: FrameHolder;
  readonly score: string | null;
  readonly you: boolean;
  readonly testId: string;
  readonly readiness: {
    readonly label: string;
    readonly ready: boolean;
  } | null;
};

export type FrameResult = {
  readonly headline: string;
  readonly reason?: string | null | undefined;
  readonly note: string | null;
  readonly scoreLabel: string | null;
  readonly standings: readonly FrameStanding[];
};

export type FrameNext = {
  readonly plays: boolean;
  readonly canCreate: boolean;
  readonly reviewable: boolean;
};

export type FrameMover = Pick<FrameSeat, 'sideLabel' | 'swatch'>;

export type FrameRecord = {
  readonly earlier: readonly string[];
  readonly selection: string;
  readonly turns: boolean;
  readonly moves: readonly string[];
  readonly perTurn: number;
  readonly movers: readonly FrameMover[];
  readonly moveHeading?: string | undefined;
  readonly firstTurnSample?:
    | readonly { readonly label: string; readonly swatch: GameSeatLook }[]
    | undefined;
  readonly displayedPly: number;
  readonly error: string;
  readonly history: boolean;
  readonly outline?: readonly GameOutlineStep[] | undefined;
};
