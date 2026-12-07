import type { GameSeatLook } from '@pkgs/game-ui-client-ts/game-seat-swatch';
export type MultiplayerMoveShown = {
  readonly ply: number;
  readonly san: string;
  readonly numbering: string;
  readonly name: string;
  readonly swatch?: GameSeatLook | undefined;
};

export type MultiplayerMovesShown = {
  readonly moves: readonly MultiplayerMoveShown[];
  readonly shownPly: number;
  readonly reviewing: { readonly after: string | null } | null;
  readonly heading?: string | undefined;
};

export type MultiplayerRecordView = {
  readonly record: string;
  readonly finalPosition: string;
};

export type MultiplayerOffer = 'none' | 'offer' | 'offered' | 'answer';

export type MultiplayerOfferVotes = {
  readonly agreed: number;
  readonly total: number;
};

export type MultiplayerConfirm = 'resign' | 'abort';

export type MultiplayerGameView = {
  readonly timeControl?: string | undefined;
  readonly target?: string | undefined;
  readonly players: number;
  readonly leave: MultiplayerConfirm | null;
  readonly draw: MultiplayerOffer;
  readonly drawVotes?: MultiplayerOfferVotes | undefined;
  readonly rematch: MultiplayerOffer;
  readonly rematchVotes?: MultiplayerOfferVotes | undefined;
  readonly newOpponent: boolean;
  readonly flip: { readonly flipped: boolean } | null;
  readonly moves: MultiplayerMovesShown | null;
  readonly record: MultiplayerRecordView | null;
};

export type MultiplayerGameCommands = {
  readonly offerDraw: () => Promise<void>;
  readonly acceptDraw: () => Promise<void>;
  readonly declineDraw: () => Promise<void>;
  readonly offerRematch: () => Promise<void>;
  readonly acceptRematch: () => Promise<void>;
  readonly declineRematch: () => Promise<void>;
  readonly newOpponent: () => Promise<void>;
  readonly ask: (kind: MultiplayerConfirm) => void;
  readonly flip: () => void;
  readonly chooseMove: (ply: number) => void;
  readonly stepBack: () => void;
  readonly stepForward: () => void;
  readonly goToStart: () => void;
  readonly returnToCurrent: () => void;
  readonly copy: (text: string) => Promise<void>;
};
