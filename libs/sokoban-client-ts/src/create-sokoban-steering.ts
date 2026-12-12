import {
  applySokobanMove,
  encodeSokobanAction,
} from '@libs/sokoban-shared-ts/sokoban-position';
import type {
  SokobanBoard,
  SokobanDirection,
  SokobanPosition,
} from '@libs/sokoban-shared-ts/sokoban-types';
import { type Accessor, createEffect, createSignal, untrack } from 'solid-js';
import { cellOf } from './sokoban-board-view';

const QUEUE_LIMIT = 4;
type Refusal = { readonly code: string; readonly message: string };

export function createSokobanSteering(args: {
  readonly board: Accessor<SokobanBoard>;
  readonly position: Accessor<SokobanPosition>;
  readonly disabled: Accessor<boolean>;
  readonly readOnly?: Accessor<boolean>;
  readonly onAction: (action: string) => void;
}) {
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
  const steer = (direction: SokobanDirection, repeated = false): void => {
    if (args.readOnly?.()) return;
    if (!args.disabled()) {
      attempt(direction);
      return;
    }
    // Held steps expire with the press. Only deliberate steps survive a save.
    if (repeated) return;
    if (queued().length >= QUEUE_LIMIT) {
      setQueueOverflow(true);
      return;
    }
    setQueued((waiting) => [...waiting, direction]);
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
  const tap = (index: number): void => {
    const cell = cellOf(args.board(), index);
    const worker = args.position().worker;
    const dx = cell.x - worker.x;
    const dy = cell.y - worker.y;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return;
    steer(dx === 1 ? 'right' : dx === -1 ? 'left' : dy === 1 ? 'down' : 'up');
  };
  return { steer, tap, refusal, queueOverflow };
}
