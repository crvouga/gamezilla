import { chessGameRules } from '@pkgs/chess-board-core-shared-ts/board-rules';
import type { CaptureGhost } from '@pkgs/chess-board-core-shared-ts/capture-ghost';
import { captureGhostForTransition } from '@pkgs/chess-board-core-shared-ts/capture-ghost';
import type {
  ChessGame,
  ChessGameSnapshot,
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
  readonly snapshot: ChessGameSnapshot;
  readonly slides: boolean;
  readonly facing: BoardOrientation;
  readonly durationMs: number;
};

/** What the ghost logic remembers between frames. */
type GhostHistory = {
  prev: Position | null;
  orientation: BoardOrientation | undefined;
  animated: boolean | undefined;
  owner: CaptureOwner | undefined;
  shown: CaptureGhost | null;
};

type GhostEffects = {
  readonly clear: () => void;
  readonly show: (next: CaptureGhost | null) => void;
  readonly schedule: (durationMs: number) => void;
};

function unchangedFrame(history: GhostHistory, frame: GhostFrame): boolean {
  return (
    frame.snapshot.position === history.prev &&
    frame.slides === history.animated &&
    frame.facing === history.orientation
  );
}

/** Whether the ghost of the last capture should stay on screen for this frame. */
function retainsGhost(
  history: GhostHistory,
  next: CaptureGhost | null,
  frame: GhostFrame
): boolean {
  const { position, lastMove } = frame.snapshot;
  return (
    next === null &&
    history.shown !== null &&
    frame.slides &&
    frame.facing === history.orientation &&
    lastMove !== null &&
    ownerRemains(history.owner, position)
  );
}

function applyGhostFrame(
  history: GhostHistory,
  frame: GhostFrame,
  effects: GhostEffects
): void {
  if (unchangedFrame(history, frame)) return;
  const { position, lastMove } = frame.snapshot;
  const next = captureGhostForTransition({
    prev: history.prev,
    position,
    lastMove,
    animations:
      frame.slides &&
      (history.orientation === undefined ||
        frame.facing === history.orientation),
  });
  const retained = retainsGhost(history, next, frame);
  history.prev = position;
  history.animated = frame.slides;
  history.orientation = frame.facing;
  if (retained) return;
  effects.clear();
  effects.show(next);
  history.owner = undefined;
  if (next === null) return;
  history.owner = captureOwner(position, lastMove);
  effects.schedule(frame.durationMs);
}

function createCaptureGhost(
  args: ChessBoardModelArgs,
  game: Accessor<ChessGameSnapshot>
): Accessor<CaptureGhost | null> {
  const [ghost, setGhost] = createSignal<CaptureGhost | null>(null);
  const history: GhostHistory = {
    prev: null,
    orientation: undefined,
    animated: undefined,
    owner: undefined,
    shown: null,
  };
  let handle: unknown;
  const clear = (): void => {
    if (handle !== undefined) args.timers.clearTimeout(handle);
    handle = undefined;
  };
  onCleanup(clear);
  const show = (next: CaptureGhost | null): void => {
    history.shown = next;
    setGhost(next);
  };
  const schedule = (durationMs: number): void => {
    handle = args.timers.setTimeout(() => {
      handle = undefined;
      show(null);
    }, durationMs);
  };
  createEffect(
    (): GhostFrame => ({
      snapshot: game(),
      slides: args.animated(),
      facing: args.orientation(),
      durationMs: args.moveDurationMs(),
    }),
    (frame) => applyGhostFrame(history, frame, { clear, show, schedule })
  );
  return ghost;
}

type SoundWiring = {
  readonly cancelSound: () => void;
  readonly soundOn: () => boolean;
  readonly playMove: (move: Move, post: PostMoveAudio) => void;
};

function createSoundWiring(args: ChessBoardModelArgs): SoundWiring {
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
  const playMove = (move: Move, post: PostMoveAudio): void => {
    args.sounds.cancel();
    if (!soundOn()) return;
    scheduler.apply(move, post, {
      captureDelayMs:
        untrack(args.animated) && move.captured !== undefined
          ? untrack(args.moveDurationMs)
          : 0,
    });
  };
  return { cancelSound, soundOn, playMove };
}

function createActions(
  args: ChessBoardModelArgs,
  wiring: SoundWiring
): BoardInteraction {
  return new BoardInteraction(
    chessGameRules(args.game),
    {
      onApplied: (result) => {
        wiring.playMove(result.move, result);
        args.onMove(result.move);
      },
      onIllegal: () => {
        if (wiring.soundOn()) args.sounds.playIllegal();
        args.onIllegal();
      },
    },
    untrack(args.interactive)
  );
}

/** Keeps the interaction's settings in step with the board's props. */
function syncActionSettings(
  args: ChessBoardModelArgs,
  actions: BoardInteraction
): void {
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
  const wiring = createSoundWiring(args);
  const actions = createActions(args, wiring);
  syncActionSettings(args, actions);

  const game = createSubscriptionSignal(args.game);
  const interaction = createSubscriptionSignal(actions);

  createExternalFenSync(args, actions, wiring.playMove, wiring.cancelSound);

  createEffect(
    () => game().turn,
    () => {
      actions.flushPremmove();
    },
    { defer: true }
  );

  const tracker = createPieceRowsTracker();
  const rows = createMemo(() => {
    const snapshot = game();
    return tracker.next(snapshot.position, snapshot.lastMove);
  });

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
