import type { BoardInteraction } from '@pkgs/chess-board-core-shared-ts/interaction';
import type { Square } from '@pkgs/chess-board-core-shared-ts/types';

export const MOUSE_DRAG_THRESHOLD_PX = 4;
export const TOUCH_DRAG_THRESHOLD_PX = 8;

export type PointerSessionState =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'drag';
      readonly from: Square;
      readonly wasSelected: boolean;
      readonly moved: boolean;
      readonly startX: number;
      readonly startY: number;
      readonly threshold: number;
    }
  | {
      readonly kind: 'press';
      readonly square: Square;
    };

export type PointerSessionInteraction = Pick<
  BoardInteraction,
  'getSnapshot' | 'canDrag' | 'beginDrag' | 'cancelDrag' | 'drop' | 'tap'
>;

export type PointerSession = {
  readonly state: () => PointerSessionState;
  readonly down: (
    square: Square | null,
    clientX?: number,
    clientY?: number,
    pointerType?: string
  ) => void;
  readonly move: (clientX: number, clientY: number) => boolean;
  readonly up: (square: Square | null) => void;
  readonly cancel: () => void;
};

const IDLE: PointerSessionState = { kind: 'idle' };

function thresholdForPointer(pointerType: string | undefined): number {
  return pointerType === 'touch'
    ? TOUCH_DRAG_THRESHOLD_PX
    : MOUSE_DRAG_THRESHOLD_PX;
}

function finishDrag(
  interaction: PointerSessionInteraction,
  drag: Extract<PointerSessionState, { readonly kind: 'drag' }>,
  to: Square | null
): void {
  const { from, wasSelected, moved } = drag;
  if (to === null || to === from) {
    interaction.cancelDrag();
    if (!moved && !wasSelected) interaction.tap(from);
    return;
  }
  interaction.drop(from, to);
}

export function createPointerSession(
  interaction: PointerSessionInteraction
): PointerSession {
  let state: PointerSessionState = IDLE;

  return {
    state: () => state,
    down(square, clientX = 0, clientY = 0, pointerType) {
      if (square === null || !interaction.getSnapshot().interactive) {
        state = IDLE;
        return;
      }
      const wasSelected = interaction.getSnapshot().selected === square;
      if (interaction.canDrag(square) && interaction.beginDrag(square)) {
        state = {
          kind: 'drag',
          from: square,
          wasSelected,
          moved: false,
          startX: clientX,
          startY: clientY,
          threshold: thresholdForPointer(pointerType),
        };
        return;
      }
      state = { kind: 'press', square };
    },
    move(clientX, clientY) {
      if (state.kind !== 'drag' || state.moved) return false;
      const travel = Math.hypot(clientX - state.startX, clientY - state.startY);
      if (travel < state.threshold) return false;
      state = { ...state, moved: true };
      return true;
    },
    up(square) {
      const current = state;
      state = IDLE;
      if (current.kind === 'drag') {
        const to = current.moved ? square : current.from;
        finishDrag(interaction, current, to);
        return;
      }
      if (current.kind === 'press' && square === current.square) {
        interaction.tap(square);
      }
    },
    cancel() {
      if (state.kind === 'drag') interaction.cancelDrag();
      state = IDLE;
    },
  };
}
