import {
  applySokobanMove,
  encodeSokobanAction,
  walkingRoute,
} from '@libs/sokoban-shared-ts/sokoban-position';
import type {
  SokobanBoard,
  SokobanDirection,
  SokobanPosition,
} from '@libs/sokoban-shared-ts/sokoban-types';
import { isStandable } from '@libs/sokoban-shared-ts/sokoban-types';
import { type Accessor, createEffect, createSignal, untrack } from 'solid-js';
import { cellOf } from './sokoban-board-view';

const QUEUE_LIMIT = 4;
type Refusal = { readonly code: string; readonly message: string };

type Steering = {
  readonly board: Accessor<SokobanBoard>;
  readonly position: Accessor<SokobanPosition>;
  readonly disabled: Accessor<boolean>;
  readonly readOnly?: Accessor<boolean>;
  readonly onAction: (action: string) => void;
};
export function createSokobanSteering(args: Steering) {
  const [refusal, setRefusal] = createSignal((): Refusal | null => {
    args.position();
    return null;
  });
  const [queued, setQueued] = createSignal<readonly SokobanDirection[]>([]);
  const [queueOverflow, setQueueOverflow] = createSignal(false);
  const attempt = (direction: SokobanDirection): void => {
    setQueueOverflow(false);
    const moved = applySokobanMove(args.board(), args.position(), direction);
    if (!moved.valid) {
      setRefusal(moved.issues[0] ?? null);
      setQueued([]);
      return;
    }
    setRefusal(null);
    args.onAction(encodeSokobanAction(direction));
  };
  const route = createWalking(args, attempt);
  const steer = (direction: SokobanDirection, repeated = false): void => {
    route.cancel();
    if (args.readOnly?.()) return;
    if (!args.disabled()) attempt(direction);
    else if (!repeated) {
      if (queued().length >= QUEUE_LIMIT) setQueueOverflow(true);
      else setQueued((waiting) => [...waiting, direction]);
    }
  };
  createEffect(
    () => [args.disabled(), args.position(), args.readOnly?.()] as const,
    ([disabled, , readOnly]) => {
      if (readOnly) {
        setQueued([]);
        setQueueOverflow(false);
        return;
      }
      const [next, ...rest] = untrack(queued);
      if (disabled || next === undefined) return;
      setQueued(rest);
      untrack(() => attempt(next));
    }
  );
  const tap = (index: number) => {
    const cell = cellOf(args.board(), index);
    const worker = args.position().worker;
    const dx = cell.x - worker.x;
    const dy = cell.y - worker.y;
    if (Math.abs(dx) + Math.abs(dy) === 1)
      steer(dx === 1 ? 'right' : dx === -1 ? 'left' : dy === 1 ? 'down' : 'up');
    else route.walkTo(index);
  };
  return { steer, tap, refusal, queueOverflow };
}

function createWalking(
  args: Steering,
  attempt: (direction: SokobanDirection) => void
) {
  let walk: SokobanDirection[] = [];
  let expected = 0;
  let layout: SokobanBoard | undefined;
  function continueWalk() {
    const next = walk.shift();
    if (!next) return;
    expected = args.position().moves + 1;
    attempt(next);
  }
  createEffect(
    () =>
      [
        args.position(),
        args.disabled(),
        args.readOnly?.(),
        args.board(),
      ] as const,
    ([position, disabled, readOnly, board]) => {
      if (!walk.length || disabled) return;
      if (readOnly || layout !== board || position.moves !== expected) {
        walk = [];
        return;
      }
      untrack(continueWalk);
    }
  );
  function walkTo(index: number) {
    if (args.disabled() || args.readOnly?.()) return;
    const board = args.board();
    layout = board;
    const worker = args.position().worker;
    const at = (point: typeof worker) => point.y * board.width + point.x;
    const boxes = new Set(args.position().crates.map(at));
    walk = walkingRoute(
      board.width,
      at(worker),
      index,
      (i) => isStandable(board.squares[i] ?? null) && !boxes.has(i)
    );
    continueWalk();
  }
  return {
    walkTo,
    cancel: () => {
      walk = [];
    },
  };
}
