import type { PuzzleNavIntent } from './puzzle-nav';
import { puzzleNavIntentFromSwipe } from './puzzle-nav';

export type PuzzleSwipeHandlers = {
  readonly onPointerDown: (event: PointerEvent) => void;
  readonly onPointerUp: (event: PointerEvent) => void;
  readonly onPointerCancel: () => void;
};

type Origin = { x: number; y: number } | null;

export function puzzleSwipeHandlers(
  onNavigate: (intent: PuzzleNavIntent) => void
): PuzzleSwipeHandlers {
  const origin: { current: Origin } = { current: null };
  return {
    onPointerDown(event) {
      origin.current = { x: event.clientX, y: event.clientY };
    },
    onPointerUp(event) {
      const from = origin.current;
      origin.current = null;
      if (from === null) return;
      const intent = puzzleNavIntentFromSwipe({
        dx: event.clientX - from.x,
        dy: event.clientY - from.y,
      });
      if (intent !== null) onNavigate(intent);
    },
    onPointerCancel() {
      origin.current = null;
    },
  };
}
