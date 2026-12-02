import { chessGameRules } from '@pkgs/chess-board-core-shared-ts/board-rules';
import type { CaptureGhost } from '@pkgs/chess-board-core-shared-ts/capture-ghost';
import { captureGhostForTransition } from '@pkgs/chess-board-core-shared-ts/capture-ghost';
import {
  ChessGame,
  type ChessGameSnapshot,
} from '@pkgs/chess-board-core-shared-ts/game';
import { indexFromSquare } from '@pkgs/chess-board-core-shared-ts/geometry';
import type { BoardInteractionSnapshot } from '@pkgs/chess-board-core-shared-ts/interaction';
import { BoardInteraction } from '@pkgs/chess-board-core-shared-ts/interaction';
import type {
  ChessMoveSoundPlayer,
  PostMoveAudio,
} from '@pkgs/chess-board-core-shared-ts/move-sound';
import { createMoveSoundScheduler } from '@pkgs/chess-board-core-shared-ts/move-sound';
import { pieceCode } from '@pkgs/chess-board-core-shared-ts/piece-code';
import type { ChessPieceRow } from '@pkgs/chess-board-core-shared-ts/piece-rows';
import { createPieceRowsTracker } from '@pkgs/chess-board-core-shared-ts/piece-rows';
import type {
  BoardOrientation,
  Move,
  PieceColor,
  Position,
  Square,
} from '@pkgs/chess-board-core-shared-ts/types';
import type { ChessBoardArrival } from '@pkgs/chess-board-root-shared-ts/chess-board-types';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { createSubscriptionSignal } from '@pkgs/solid-context-client-ts/subscription-signal';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
} from 'solid-js';

export type ChessBoardModelArgs = {
  readonly game: ChessGame;
  readonly fen: Accessor<string | undefined>;
  readonly fenSyncKey: Accessor<number | undefined>;
  readonly interactive: Accessor<boolean>;
  readonly soundEnabled: Accessor<boolean>;
  readonly endSound: Accessor<boolean>;
  readonly arrival: Accessor<ChessBoardArrival | null | undefined>;
  readonly orientation: Accessor<BoardOrientation>;
  readonly animated: Accessor<boolean>;
  readonly moveDurationMs: Accessor<number>;
  readonly onMove: (move: Move) => void;
  readonly onIllegal: () => void;
  readonly sounds: ChessMoveSoundPlayer & { readonly cancel: () => void };
  readonly timers: Timers;
  readonly premoves: Accessor<boolean>;
  readonly autoPromoteQueen: Accessor<boolean>;
  readonly playerColor: Accessor<PieceColor | null>;
};

export type ChessBoardModel = {
  readonly game: Accessor<ChessGameSnapshot>;
  readonly interaction: Accessor<BoardInteractionSnapshot>;
  readonly actions: BoardInteraction;
  readonly rows: Accessor<readonly ChessPieceRow[]>;
  readonly captureGhost: Accessor<CaptureGhost | null>;
  readonly captureTargets: Accessor<readonly Square[]>;
};

function createExternalFenSync(
  args: ChessBoardModelArgs,
  interaction: BoardInteraction,
  playMove: (move: Move, post: PostMoveAudio) => void,
  cancelSound: () => void
): void {
  let prevFenProp: string | undefined;
  let prevKey: number | undefined;
  let seen = false;
  createEffect(
    () => [args.fen(), args.fenSyncKey()] as const,
    ([fen, key]) => {
      if (fen === undefined || fen.length === 0) return;
      if (seen && fen === prevFenProp && key === prevKey) return;
      const localFen = args.game.getSnapshot().fen;
      seen = true;
      prevFenProp = fen;
      prevKey = key;
      if (localFen === fen) return;
      const result = args.game.applyExternalFen(fen);
      if (result === null) return;
      cancelSound();
      interaction.clear({ retainPremmove: result.moved !== null });
      if (result.moved !== null) {
        playMove(result.moved, result);
        interaction.flushPremmove();
        return;
      }
      interaction.clear();
      args.game.clearLastMove();
    }
  );
}

const heardArrivals = new WeakSet<ChessBoardArrival>();

function createArrivalSound(
  args: ChessBoardModelArgs,
  playMove: (move: Move, post: PostMoveAudio, slides: boolean) => void
): void {
  createEffect(
    () => [args.arrival(), args.fen()] as const,
    ([arrival, fen]) => {
      if (arrival === null || arrival === undefined) return;
      if (arrival.after !== fen || heardArrivals.has(arrival)) return;
      heardArrivals.add(arrival);
      if (args.game.getSnapshot().lastMove !== null) return;
      const result = new ChessGame(arrival.before).applyExternalFen(
        arrival.after
      );
      if (!result?.moved) return;
      playMove(result.moved, result, false);
    }
  );
}

type CaptureOwner = { square: Square; code: string };
function captureOwner(
  position: Position,
  move: Move | null
): CaptureOwner | undefined {
  if (move === null) return undefined;
  const piece = position[indexFromSquare(move.to)];
  if (piece === undefined || piece === null) return undefined;
  return { square: move.to, code: pieceCode(piece.color, piece.type) ?? '' };
}
function ownerRemains(owner: CaptureOwner | undefined, position: Position) {
  if (owner === undefined) return false;
  const piece = position[indexFromSquare(owner.square)];
  return (
    piece !== undefined &&
    piece !== null &&
    pieceCode(piece.color, piece.type) === owner.code
  );
}

type GhostFrame = {
  readonly position: Position;
  readonly lastMove: Move | null;
  readonly slides: boolean;
  readonly facing: BoardOrientation;
  readonly durationMs: number;
};

type GhostMemory = {
  prev: Position | null;
  animated: boolean | undefined;
  orientation: BoardOrientation | undefined;
  owner: CaptureOwner | undefined;
};

function isUnchangedFrame(frame: GhostFrame, memory: GhostMemory): boolean {
  return (
    frame.position === memory.prev &&
    frame.slides === memory.animated &&
    frame.facing === memory.orientation
  );
}

function computeGhost(
  frame: GhostFrame,
  memory: GhostMemory
): CaptureGhost | null {
  return captureGhostForTransition({
    prev: memory.prev,
    position: frame.position,
    lastMove: frame.lastMove,
    animations:
      frame.slides &&
      (memory.orientation === undefined || frame.facing === memory.orientation),
  });
}

function isGhostRetained(
  frame: GhostFrame,
  memory: GhostMemory,
  shown: CaptureGhost | null,
  next: CaptureGhost | null
): boolean {
  return (
    next === null &&
    shown !== null &&
    frame.slides &&
    frame.facing === memory.orientation &&
    frame.lastMove !== null &&
    ownerRemains(memory.owner, frame.position)
  );
}

function rememberFrame(memory: GhostMemory, frame: GhostFrame): void {
  memory.prev = frame.position;
  memory.animated = frame.slides;
  memory.orientation = frame.facing;
}

function createCaptureGhost(
  args: ChessBoardModelArgs,
  game: Accessor<ChessGameSnapshot>
): Accessor<CaptureGhost | null> {
  const [ghost, setGhost] = createSignal<CaptureGhost | null>(null);
  const memory: GhostMemory = {
    prev: null,
    animated: undefined,
    orientation: undefined,
    owner: undefined,
  };
  let handle: unknown;
  const clear = (): void => {
    if (handle !== undefined) args.timers.clearTimeout(handle);
    handle = undefined;
  };
  onCleanup(clear);
  let shown: CaptureGhost | null = null;
  const show = (next: CaptureGhost | null): void => {
    shown = next;
    setGhost(next);
  };
  const scheduleHide = (durationMs: number): void => {
    handle = args.timers.setTimeout(() => {
      handle = undefined;
      show(null);
    }, durationMs);
  };
  createEffect(
    () =>
      ({
        snapshot: game(),
        slides: args.animated(),
        facing: args.orientation(),
        durationMs: args.moveDurationMs(),
      }) as const,
    ({ snapshot, slides, facing, durationMs }) => {
      const frame: GhostFrame = {
        position: snapshot.position,
        lastMove: snapshot.lastMove,
        slides,
        facing,
        durationMs,
      };
      if (isUnchangedFrame(frame, memory)) return;
      const next = computeGhost(frame, memory);
      const retained = isGhostRetained(frame, memory, shown, next);
      rememberFrame(memory, frame);
      if (retained) return;
      clear();
      show(next);
      memory.owner = undefined;
      if (next === null) return;
      memory.owner = captureOwner(frame.position, frame.lastMove);
      scheduleHide(durationMs);
    }
  );
  return ghost;
}

type MoveSounds = {
  readonly cancelSound: () => void;
  readonly playMove: (
    move: Move,
    post: PostMoveAudio,
    slides?: boolean
  ) => void;
  readonly soundOn: () => boolean;
};

function createMoveSounds(args: ChessBoardModelArgs): MoveSounds {
  const scheduler = createMoveSoundScheduler(args.sounds, args.timers);
  const cancelSound = (): void => {
    scheduler.dispose();
    args.sounds.cancel();
  };
  onCleanup(cancelSound);
  createEffect(
    () => args.soundEnabled(),
    (enabled) => {
      if (!enabled) cancelSound();
    }
  );
  const soundOn = (): boolean => untrack(args.soundEnabled);
  const playMove = (move: Move, post: PostMoveAudio, slides = true): void => {
    args.sounds.cancel();
    if (!soundOn()) return;
    scheduler.apply(
      move,
      untrack(args.endSound) ? post : { ...post, isGameOver: false },
      {
        captureDelayMs:
          slides && untrack(args.animated) && move.captured !== undefined
            ? untrack(args.moveDurationMs)
            : 0,
      }
    );
  };
  return { cancelSound, playMove, soundOn };
}

function createBoardActions(
  args: ChessBoardModelArgs,
  sounds: MoveSounds
): BoardInteraction {
  const actions = new BoardInteraction(
    chessGameRules(args.game),
    {
      onApplied: (result) => {
        sounds.playMove(result.move, result);
        args.onMove(result.move);
      },
      onIllegal: () => {
        if (sounds.soundOn()) args.sounds.playIllegal();
        args.onIllegal();
      },
    },
    untrack(args.interactive)
  );
  createEffect(args.interactive, (value) => {
    actions.setInteractive(value);
  });
  createEffect(args.premoves, (value) => {
    actions.setPremovesEnabled(value);
  });
  createEffect(args.autoPromoteQueen, (value) => {
    actions.setAutoPromoteQueen(value);
  });
  createEffect(args.playerColor, (value) => {
    actions.setPlayerColor(value);
  });
  return actions;
}

function createPremoveFlush(
  game: Accessor<ChessGameSnapshot>,
  actions: BoardInteraction
): void {
  createEffect(
    () => game().turn,
    () => {
      actions.flushPremmove();
    },
    { defer: true }
  );
}

function createRows(
  game: Accessor<ChessGameSnapshot>
): Accessor<readonly ChessPieceRow[]> {
  const tracker = createPieceRowsTracker();
  return createMemo(() => {
    const snapshot = game();
    return tracker.next(snapshot.position, snapshot.lastMove);
  });
}

function createCaptureTargets(
  args: ChessBoardModelArgs,
  game: Accessor<ChessGameSnapshot>,
  interaction: Accessor<BoardInteractionSnapshot>
): Accessor<readonly Square[]> {
  return createMemo(() => {
    const current = game();
    const ix = interaction();
    const from = ix.selected ?? ix.dragFrom;
    return from === null || current.isGameOver
      ? []
      : args.game.legalCapturesFrom(from);
  });
}

export function createChessBoardModel(
  args: ChessBoardModelArgs
): ChessBoardModel {
  const sounds = createMoveSounds(args);
  const actions = createBoardActions(args, sounds);
  const game = createSubscriptionSignal(args.game);
  const interaction = createSubscriptionSignal(actions);

  createExternalFenSync(args, actions, sounds.playMove, sounds.cancelSound);
  createArrivalSound(args, sounds.playMove);
  createPremoveFlush(game, actions);

  const rows = createRows(game);
  const captureTargets = createCaptureTargets(args, game, interaction);
  return {
    game,
    interaction,
    actions,
    rows,
    captureGhost: createCaptureGhost(args, game),
    captureTargets,
  };
}
