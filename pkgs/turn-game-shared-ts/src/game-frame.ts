import type { GameBoardProps } from './game-presentation';
import type { GameSide, GameWinner } from './game-rules';
import { winningSides } from './game-rules';

export const FRAME_SEAT_LIMIT = 8;
export type FrameSeatCount = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type FramePlayerColor = FrameSeatCount;

export type FrameBoardPaint =
  | 'disc-one'
  | 'disc-two'
  | 'trail-one'
  | 'trail-two'
  | 'trail-three'
  | 'trail-four'
  | 'pawn-one'
  | 'pawn-two'
  | 'pawn-three'
  | 'pawn-four';

export const FRAME_BOARD_PAINTS: readonly FrameBoardPaint[] = [
  'disc-one',
  'disc-two',
  'trail-one',
  'trail-two',
  'trail-three',
  'trail-four',
  'pawn-one',
  'pawn-two',
  'pawn-three',
  'pawn-four',
];

export type FrameSeatPaint = FramePlayerColor | FrameBoardPaint;

export type GameSeatLook =
  | { readonly color: FrameSeatPaint; readonly mark?: string }
  | { readonly color?: FrameSeatPaint; readonly mark: string };

export type GamePlayers = {
  readonly min: FrameSeatCount;
  readonly max: FrameSeatCount;
  readonly default: FrameSeatCount;
  readonly modes?: Readonly<Partial<Record<FrameSeatCount, string>>>;
};

export type GameOptionChoice = {
  readonly value: string;
  readonly label: () => string;
};

export type GameOptionGroup =
  | {
      readonly kind: 'choice';
      readonly id: string;
      readonly label: () => string;
      readonly options: readonly GameOptionChoice[];
      readonly default: string;
      readonly read: (position: string) => string;
      readonly encode: (value: string) => string;
    }
  | {
      readonly kind: 'count';
      readonly id: string;
      readonly label: () => string;
      readonly min: number;
      readonly max: number;
      readonly default: number;
      readonly read: (position: string) => number;
      readonly encode: (value: number) => string;
    };

export type GameSeatStat = { readonly label: string; readonly value: string };

export type GameStanding = {
  readonly side: GameSide;
  readonly place: number;
  readonly score: string | null;
};

export type GameResultSummary = {
  readonly scoreLabel: string | null;
  readonly standings: readonly GameStanding[];
};

export type GameActionIcon =
  | 'check'
  | 'cancel'
  | 'undo'
  | 'redo'
  | 'shuffle'
  | 'skip'
  | 'exchange'
  | 'move'
  | 'wall-h'
  | 'wall-v'
  | 'play';

export type GameFrameAction = {
  readonly id: string;
  readonly label: string;
  readonly icon?: GameActionIcon;
  readonly enabled: boolean;
  readonly emphasis?: 'primary';
  readonly placement?: 'before-board' | 'session';
  readonly pressed?: boolean;
  readonly run: () => void;
};

export type GameOutlineStep = {
  readonly label: string;
  readonly detail: string;
  readonly current: boolean;
};

export type GamePlayerName = (side: GameSide) => string | null;

export type GameFrameSeat = {
  readonly side: GameSide;
  readonly look: GameSeatLook;
  readonly name?: string | undefined;
};

export type GameFrameBoardProps = GameBoardProps & {
  readonly viewer: GameSide | null;
  readonly seats: readonly GameFrameSeat[];
};

export type GameFrameBoardSession<View> = {
  readonly Board: () => View;
  readonly actions: () => readonly GameFrameAction[];
  readonly controls?: () => View;
  readonly line?: () => string | null;
};

export type GameFrameCompactInset = 'standard' | 'narrow' | 'narrowest';

export type GameFrame<View> = {
  readonly players: GamePlayers;
  readonly compactInset?: GameFrameCompactInset;
  readonly firstTurnSample?: readonly {
    readonly label: string;
    readonly look: GameSeatLook;
  }[];
  readonly drawOffers: boolean | ((position: string) => boolean);
  readonly boardSeats?: boolean;
  readonly boardFit?: 'square';
  readonly boardAlign?: 'start';
  readonly boardWorkspace?: boolean;
  readonly options: readonly GameOptionGroup[];
  readonly target?: (position: string) => string;
  readonly seats: {
    readonly look: (side: GameSide) => GameSeatLook;
    readonly stat: (position: string, side: GameSide) => GameSeatStat | null;
    readonly facts: (
      position: string,
      side: GameSide,
      committed: readonly GameSide[]
    ) => readonly string[];
    readonly out: (position: string, side: GameSide) => boolean;
  };
  readonly createBoard: (
    props: GameFrameBoardProps
  ) => GameFrameBoardSession<View>;
  readonly turnStatus: (
    position: string,
    viewer: GameSide | null,
    committed: readonly GameSide[],
    nameOf: GamePlayerName
  ) => string | null;
  readonly result: (position: string, winner: GameWinner) => GameResultSummary;
  readonly outline?: (position: string) => readonly GameOutlineStep[];
};

export function frameOffersDraws(
  frame: Pick<GameFrame<unknown>, 'drawOffers'>,
  position: string
): boolean {
  return typeof frame.drawOffers === 'function'
    ? frame.drawOffers(position)
    : frame.drawOffers;
}

function byPlace(standings: readonly GameStanding[]): readonly GameStanding[] {
  return [...standings].sort((a, b) => a.place - b.place);
}

const NO_ACTIONS: readonly GameFrameAction[] = Object.freeze([]);

export function boardOnly<View>(
  Board: (props: GameBoardProps) => View
): (props: GameFrameBoardProps) => GameFrameBoardSession<View> {
  return (props) => ({ Board: () => Board(props), actions: () => NO_ACTIONS });
}

const NO_FACTS: readonly string[] = Object.freeze([]);

export function lookOnlySeats(
  look: (side: GameSide) => GameSeatLook
): GameFrame<unknown>['seats'] {
  return { look, stat: () => null, facts: () => NO_FACTS, out: () => false };
}

export function fixedPlayers(count: FrameSeatCount): GamePlayers {
  return { min: count, max: count, default: count };
}

export function standingsFromWinner(
  winner: GameWinner,
  sides: readonly GameSide[]
): readonly GameStanding[] {
  const winners = winningSides(winner, sides);
  return byPlace(
    sides.map((side) => ({
      side,
      place: winners.includes(side) ? 1 : winners.length + 1,
      score: null,
    }))
  );
}

export function standingsByScore(args: {
  readonly winner: GameWinner;
  readonly sides: readonly GameSide[];
  readonly score: (side: GameSide) => number;
  readonly best: 'highest' | 'lowest';
}): readonly GameStanding[] {
  const winners = winningSides(args.winner, args.sides);
  const better = (a: number, b: number) =>
    args.best === 'highest' ? a > b : a < b;
  const rest = args.sides.filter((side) => !winners.includes(side));
  return byPlace(
    args.sides.map((side) => {
      const score = args.score(side);
      const place = winners.includes(side)
        ? 1
        : winners.length +
          1 +
          rest.filter((other) => better(args.score(other), score)).length;
      return { side, place, score: String(score) };
    })
  );
}
