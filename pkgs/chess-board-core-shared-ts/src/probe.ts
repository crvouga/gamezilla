import { Chess } from 'chess.js';

import { squareCenter, squareFromIndex } from './geometry';
import { pieceCode } from './piece-code';
import { positionFromChess } from './position';
import type {
  BoardOrientation,
  Move,
  PieceCode,
  PieceColor,
  Square,
} from './types';

export const DEFAULT_CHESS_BOARD_TEST_ID = 'chess-board';

export function chessBoardProbeTestId(boardTestId: string): string {
  return `${boardTestId}-probe`;
}

export function chessBoardSquareTestId(
  boardTestId: string,
  square: Square
): string {
  return `${boardTestId}-square-${square}`;
}

export type ChessBoardPromotionChoice =
  | NonNullable<Move['promotion']>
  | 'cancel';

export function chessBoardPromotionTestId(
  boardTestId: string,
  choice: ChessBoardPromotionChoice
): string {
  return `${boardTestId}-promotion-${choice}`;
}

export function chessBoardLiveRegionTestId(boardTestId: string): string {
  return `${boardTestId}-live`;
}

export type ChessBoardLayer =
  | 'squares'
  | 'pieces'
  | 'shapes'
  | 'arrows'
  | 'feedback';

export const CHESS_BOARD_LAYERS: readonly ChessBoardLayer[] = [
  'squares',
  'pieces',
  'shapes',
  'arrows',
  'feedback',
];

export function chessBoardLayerTestId(
  boardTestId: string,
  layer: ChessBoardLayer
): string {
  return `${boardTestId}-layer-${layer}`;
}

export type ChessBoardPaintKind =
  | 'piece'
  | 'capture-ghost'
  | 'premove-ghost'
  | 'selected'
  | 'check'
  | 'premove'
  | 'last-move'
  | 'highlight'
  | 'dot'
  | 'ring'
  | 'circle'
  | 'arrow'
  | 'arrow-preview'
  | 'feedback';

export type ChessBoardPaint = string;

const PAINT_OPEN = '⟦';
const PAINT_CLOSE = '⟧';
const PAINT_PATTERN = /⟦([^⟦⟧]+)⟧/g;

export function chessBoardPaintToken(args: {
  readonly kind: ChessBoardPaintKind;
  readonly at: string;
  readonly detail?: string | undefined;
}): string {
  const head =
    args.detail === undefined ? args.kind : `${args.kind}:${args.detail}`;
  return `${PAINT_OPEN}${head}@${args.at}${PAINT_CLOSE}`;
}

export function parseChessBoardPaint(
  text: string | null
): readonly ChessBoardPaint[] {
  const out: ChessBoardPaint[] = [];
  for (const match of (text ?? '').matchAll(PAINT_PATTERN)) {
    const token = match[1];
    if (token !== undefined) out.push(token);
  }
  return out.sort();
}

export type ChessBoardProbePiece = {
  readonly square: Square;
  readonly piece: PieceCode;
  readonly x: number;
  readonly y: number;
};

export type ChessBoardProbeStatus =
  | 'playing'
  | 'checkmate'
  | 'stalemate'
  | 'draw';

export type ChessBoardProbeMove = {
  readonly from: Square;
  readonly to: Square;
};

export type ChessBoardProbeInteraction = {
  readonly interactive: boolean;
  readonly selected: Square | null;
  readonly legalTargets: readonly Square[];
  readonly lastMove: ChessBoardProbeMove | null;
  readonly promotion:
    | (ChessBoardProbeMove & { readonly color: PieceColor })
    | null;
  readonly premoves: readonly ChessBoardProbeMove[];
  readonly cursor: Square;
};

export type ChessBoardProbe = ChessBoardProbeInteraction & {
  readonly size: number;
  readonly orientation: BoardOrientation;
  readonly fen: string;
  readonly turn: PieceColor;
  readonly inCheck: boolean;
  readonly status: ChessBoardProbeStatus;
  readonly pieces: readonly ChessBoardProbePiece[];
};

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function statusOf(chess: Chess): ChessBoardProbeStatus {
  if (chess.isCheckmate()) return 'checkmate';
  if (chess.isStalemate()) return 'stalemate';
  if (chess.isDraw()) return 'draw';
  return 'playing';
}

function probePieces(
  chess: Chess,
  size: number,
  orientation: BoardOrientation
): ChessBoardProbePiece[] {
  const position = positionFromChess(chess);
  const pieces: ChessBoardProbePiece[] = [];
  for (let i = 0; i < 64; i += 1) {
    const p = position[i];
    if (p === null || p === undefined) continue;
    const code = pieceCode(p.color, p.type);
    if (code === null) continue;
    const square = squareFromIndex(i);
    const center = squareCenter(square, size, orientation);
    pieces.push({
      square,
      piece: code,
      x: center.x,
      y: center.y,
    });
  }
  return pieces;
}

type ProbeLayout = {
  readonly fen?: string;
  readonly size: number;
  readonly orientation: BoardOrientation;
};

export function probeForBoardPosition(args: ProbeLayout) {
  const fen =
    args.fen !== undefined && args.fen.length > 0 ? args.fen : START_FEN;
  const chess = new Chess(fen);
  const position = {
    size: args.size,
    orientation: args.orientation,
    fen,
    turn: chess.turn(),
    inCheck: chess.inCheck(),
    status: statusOf(chess),
    pieces: probePieces(chess, args.size, args.orientation),
  };
  return (interaction: ChessBoardProbeInteraction): ChessBoardProbe => ({
    ...position,
    ...interaction,
    legalTargets: [...interaction.legalTargets].sort(),
  });
}

export function buildChessBoardProbe(
  args: ProbeLayout & { readonly interaction: ChessBoardProbeInteraction }
): ChessBoardProbe {
  return probeForBoardPosition(args)(args.interaction);
}

function isProbeScalars(v: object): boolean {
  const orientation = Reflect.get(v, 'orientation');
  const turn = Reflect.get(v, 'turn');
  return (
    typeof Reflect.get(v, 'size') === 'number' &&
    (orientation === 'white' || orientation === 'black') &&
    typeof Reflect.get(v, 'fen') === 'string' &&
    (turn === 'w' || turn === 'b')
  );
}

function isProbeLists(v: object): boolean {
  return ['pieces', 'legalTargets', 'premoves'].every((key) =>
    Array.isArray(Reflect.get(v, key))
  );
}

function isChessBoardProbeShape(value: unknown): value is ChessBoardProbe {
  return (
    typeof value === 'object' &&
    value !== null &&
    isProbeScalars(value) &&
    isProbeLists(value)
  );
}

export function parseChessBoardProbe(text: string | null): ChessBoardProbe {
  if (text === null || text.length === 0) {
    throw new Error('chess board probe: empty text');
  }
  const parsed: unknown = JSON.parse(text);
  if (!isChessBoardProbeShape(parsed)) {
    throw new Error('chess board probe: invalid shape');
  }
  return parsed;
}
