import { castlingFromRookInput } from '@pkgs/chess-rules-shared-ts/moves';
import { Chess, type Move as ChessJsMove, validateFen } from 'chess.js';
import { moveFromChessJs } from './chess-js-move';
import type { Destination } from './destinations';
import { allDestinationsFrom, destinationsFrom } from './destinations';
import { rankOf, squareOf } from './geometry';
import { inferLastMoveFromPositionDiff } from './infer-move';
import { positionFromChess } from './position';
import type { Move, PieceColor, Position, Square } from './types';

export type MoveInput = {
  from: Square;
  to: Square;
  promotion?: Move['promotion'];
};

export type TryMoveOk = {
  ok: true;
  move: Move;
  inCheck: boolean;
  isCheckmate: boolean;
  isStalemate: boolean;
  isDraw: boolean;
  isGameOver: boolean;
};

export type TryMoveResult = TryMoveOk | { ok: false };

export type ApplyExternalFenResult = {
  moved: Move | null;
  inCheck: boolean;
  isGameOver: boolean;
};

export type ChessGameSnapshot = {
  readonly fen: string;
  readonly turn: PieceColor;
  readonly position: Position;
  readonly lastMove: Move | null;
  readonly inCheck: boolean;
  readonly isCheckmate: boolean;
  readonly isStalemate: boolean;
  readonly isDraw: boolean;
  readonly isGameOver: boolean;
};

function playOnChess(chess: Chess, m: MoveInput): ChessJsMove {
  const input = {
    from: m.from,
    to: m.to,
    ...(m.promotion ? { promotion: m.promotion } : {}),
  };
  try {
    return chess.move(input);
  } catch (error) {
    const castle = castlingFromRookInput(chess, input);
    if (castle === null) throw error;
    return chess.move(castle);
  }
}

function statusOf(chess: Chess, hasLegalMoves: boolean) {
  const inCheck = chess.inCheck();
  const isCheckmate = inCheck && !hasLegalMoves;
  const isStalemate = !inCheck && !hasLegalMoves;
  const isDraw =
    !isCheckmate &&
    (isStalemate ||
      chess.isInsufficientMaterial() ||
      chess.isDrawByFiftyMoves() ||
      chess.isThreefoldRepetition());
  return {
    inCheck,
    isCheckmate,
    isStalemate,
    isDraw,
    isGameOver: isCheckmate || isDraw,
  };
}

function snapshotOf(
  chess: Chess,
  lastMove: Move | null,
  hasLegalMoves: boolean,
  position: Position = positionFromChess(chess)
): ChessGameSnapshot {
  return {
    fen: chess.fen(),
    turn: chess.turn(),
    position,
    lastMove,
    ...statusOf(chess, hasLegalMoves),
  };
}

export class ChessGame {
  private readonly chess: Chess;
  private snapshot: ChessGameSnapshot;
  private readonly listeners = new Set<() => void>();

  constructor(initialFen?: string) {
    this.chess = new Chess(
      initialFen !== undefined && validateFen(initialFen).ok
        ? initialFen
        : undefined
    );
    this.destinations = allDestinationsFrom(this.chess);
    this.snapshot = snapshotOf(this.chess, null, this.destinations.size > 0);
  }

  getSnapshot = (): ChessGameSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private commit(lastMove: Move | null, position?: Position): void {
    this.destinations = allDestinationsFrom(this.chess);
    this.publish(
      snapshotOf(this.chess, lastMove, this.destinations.size > 0, position)
    );
  }

  private publish(snapshot: ChessGameSnapshot): void {
    if (snapshot.fen !== this.snapshot.fen) {
      this.premoveTargets.clear();
    }
    this.snapshot = snapshot;
    for (const listener of [...this.listeners]) listener();
  }

  private destinations: ReadonlyMap<Square, readonly Destination[]> = new Map<
    Square,
    readonly Destination[]
  >();
  private premoveTargets = new Map<Square, readonly Square[]>();

  private destinationsOf(from: Square): readonly Destination[] {
    return this.destinations.get(from) ?? [];
  }

  legalCapturesFrom(from: Square): readonly Square[] {
    return this.destinationsOf(from)
      .filter((d) => d.capture)
      .map((d) => d.to);
  }

  legalMovesFrom(from: Square): readonly Square[] {
    const out: Square[] = [];
    for (const d of this.destinationsOf(from)) {
      out.push(d.to);
      if (d.castle !== null) {
        const rook = squareOf(d.castle === 'k' ? 'h' : 'a', rankOf(from));
        if (!out.includes(rook)) out.push(rook);
      }
    }
    return out;
  }

  premoveTargetsFrom(from: Square): readonly Square[] {
    const cached = this.premoveTargets.get(from);
    if (cached !== undefined) return cached;
    const fresh = this.computePremoveTargets(from);
    this.premoveTargets.set(from, fresh);
    return fresh;
  }

  private computePremoveTargets(from: Square): readonly Square[] {
    const parts = this.snapshot.fen.split(' ');
    if (parts.length < 2) return [];
    parts[1] = parts[1] === 'w' ? 'b' : 'w';
    try {
      const tmp = new Chess(parts.join(' '));
      return destinationsFrom(tmp, from).map((d) => d.to);
    } catch {
      return [];
    }
  }

  moveRequiresPromotion(from: Square, to: Square): boolean {
    return this.destinationsOf(from).some((d) => d.to === to && d.promotion);
  }

  tryMove(m: MoveInput): TryMoveResult {
    let move: Move;
    try {
      move = moveFromChessJs(playOnChess(this.chess, m));
    } catch {
      return { ok: false };
    }
    this.commit(move);
    const s = this.snapshot;
    return {
      ok: true,
      move,
      inCheck: s.inCheck,
      isCheckmate: s.isCheckmate,
      isStalemate: s.isStalemate,
      isDraw: s.isDraw,
      isGameOver: s.isGameOver,
    };
  }

  reset(nextFen?: string): void {
    if (nextFen !== undefined && nextFen === this.chess.fen()) return;
    try {
      if (nextFen) this.chess.load(nextFen);
      else this.chess.reset();
    } finally {
      this.commit(null);
    }
  }

  applyExternalFen(nextFen: string): ApplyExternalFenResult | null {
    if (nextFen === this.snapshot.fen) return null;
    if (!validateFen(nextFen).ok) return null;
    if (new Chess(nextFen).fen() === this.snapshot.fen) return null;
    const next = new Chess(nextFen);
    const position = positionFromChess(next);
    const inferred = inferLastMoveFromPositionDiff(
      this.snapshot.position,
      position
    );
    const moved =
      inferred !== null &&
      !this.snapshot.isGameOver &&
      next.turn() !== this.snapshot.turn &&
      this.destinationsOf(inferred.from).some(
        (d) =>
          d.to === inferred.to &&
          d.promotion === (inferred.promotion !== undefined)
      )
        ? inferred
        : null;
    this.chess.load(nextFen);
    this.commit(moved, position);
    return {
      moved,
      inCheck: this.snapshot.inCheck,
      isGameOver: this.snapshot.isGameOver,
    };
  }

  clearLastMove(): void {
    if (this.snapshot.lastMove === null) return;
    this.publish({ ...this.snapshot, lastMove: null });
  }

  undo(): boolean {
    const res = this.chess.undo();
    if (res) this.commit(null);
    return res !== null;
  }

  pgn(): string {
    return this.chess.pgn();
  }

  loadPgn(pgnText: string): boolean {
    try {
      this.chess.loadPgn(pgnText);
      this.commit(null);
      return true;
    } catch {
      return false;
    }
  }
}
