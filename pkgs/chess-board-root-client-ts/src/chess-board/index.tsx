import type { ChessBoardProps } from '@pkgs/chess-board-root-shared-ts/chess-board-types';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useOptionalHaptics } from '@pkgs/device-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, merge, Show, untrack } from 'solid-js';
import { createBoardController } from '../chess-board-controller';
import { ChessBoardFrame } from '../chess-board-frame/index';
import { ChessBoardInspection } from '../chess-board-inspection/index';
import { ChessBoardView } from '../chess-board-view/index';
import { ChessBoardGuidance } from './guidance';
import { ChessBoardLayout } from './layout';

/**
 * Solid chess board. Owns the rules (chess.js via `ChessGame`) so a parent
 * only passes a FEN and listens for moves; see {@link ChessBoardProps}.
 *
 * Rendering is compositor-first: pieces are HTML boxes placed by
 * `transform`, slides are Web Animations on `transform`, and a drag writes
 * one style per pointer event with no framework work.
 */
export function ChessBoard(input: ChessBoardProps): JSX.Element {
  const [turned, setTurned] = createSignal(false);
  const props = merge(input, {
    get orientation() {
      const original = input.orientation ?? 'white';
      if (!turned()) return original;
      return original === 'white' ? ('black' as const) : ('white' as const);
    },
  });
  const timers = useTimers();
  const ctrl = createBoardController({
    props,
    timers,
    haptics: useOptionalHaptics(),
  });
  createEffect(
    () => (props.onSelectionChange ? ctrl.model.interaction().selected : null),
    (square) => untrack(() => props.onSelectionChange)?.(square)
  );
  const board = () => (
    <ChessBoardInspection
      lastFrom={props.lastMove?.from}
      onBrowse={props.onBrowse}
      turn={() => {
        ctrl.model.actions.cancelAll();
        setTurned((v) => !v);
      }}
      fixed={props.size !== undefined}
      ctrl={ctrl}
    >
      <ChessBoardView props={props} ctrl={ctrl} />
    </ChessBoardInspection>
  );
  return (
    <ChessBoardLayout
      fitSquare={props.fitSquare}
      guidancePlacement={props.guidancePlacement}
      guidance={
        <Show when={props.showGuidance}>
          <ChessBoardGuidance props={props} ctrl={ctrl} />
        </Show>
      }
    >
      <Show
        when={
          props.showCoordinates &&
          props.coordinatePlacement?.startsWith('outside-')
        }
        fallback={board()}
      >
        <ChessBoardFrame
          orientation={props.orientation}
          ranks={props.coordinatePlacement === 'outside-end' ? 'end' : 'start'}
        >
          {board()}
        </ChessBoardFrame>
      </Show>
    </ChessBoardLayout>
  );
}
