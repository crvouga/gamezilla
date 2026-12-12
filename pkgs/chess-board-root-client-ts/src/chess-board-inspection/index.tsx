import { indexFromSquare } from '@pkgs/chess-board-core-shared-ts/geometry';
import type { Square } from '@pkgs/chess-board-core-shared-ts/types';
import { squareAt } from '@pkgs/chess-board-root-shared-ts/board-box';
import type { ChessBoardProps } from '@pkgs/chess-board-root-shared-ts/chess-board-types';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import type { JSX } from '@solidjs/web';
import { createSignal, onCleanup, Show } from 'solid-js';
import type { BoardController } from '../chess-board-controller';
import { squareName } from '../chess-board-hit-grid/index';
import type { Camera, Point } from './camera';
import { InspectionGesture } from './gesture';
import styles from './inspection.module.css';

type GestureOptions = ConstructorParameters<typeof InspectionGesture>[1];

type TravelProps = {
  readonly ctrl: BoardController;
  readonly turn: () => void;
  readonly lastFrom: Square | undefined;
  readonly onBrowse: ChessBoardProps['onBrowse'];
};
type InspectionArgs = {
  readonly props: TravelProps;
  readonly timers: Timers;
  readonly viewport: HTMLDivElement;
  readonly surface: () => HTMLDivElement | undefined;
  readonly setSquare: (square: Square | null) => void;
  readonly setInspecting: (zoomed: boolean) => void;
};

function mayHoldPress(ctrl: BoardController): boolean {
  const press = ctrl.session.state();
  return (
    press.kind === 'press' &&
    ctrl.model.interaction().selected === null &&
    ctrl.model.game().position[indexFromSquare(press.square)] === null
  );
}

function squareAtReadPoint(
  ctrl: BoardController,
  board: HTMLElement,
  point: Point
): ReturnType<typeof squareAt> {
  const width = ctrl.boardPx() || board.offsetWidth;
  return squareAt(
    { left: 0, top: 0, size: width - 2 * board.clientLeft },
    {
      x: point.x * width - board.clientLeft,
      y: point.y * width - board.clientTop,
    },
    ctrl.orientation()
  );
}

function paintView(args: InspectionArgs, view: Camera): void {
  const surface = args.surface();
  if (!surface) return;
  const zoomed = view.scale > 1;
  surface.style.transform = zoomed
    ? `translate(${view.x * 100}%, ${view.y * 100}%) scale(${view.scale})`
    : '';
  if (zoomed && !surface.inert) {
    args.viewport.focus({ preventScroll: true });
  }
  if (!zoomed) args.setSquare(null);
  surface.inert = zoomed;
  args.setInspecting(zoomed);
}

function readAt(args: InspectionArgs, point: Point): void {
  const board = args.surface()?.firstElementChild;
  if (!(board instanceof HTMLElement)) return;
  args.setSquare(squareAtReadPoint(args.props.ctrl, board, point));
}

function inspectionOptions(args: InspectionArgs): GestureOptions {
  const ctrl = args.props.ctrl;
  return {
    timers: args.timers,
    cancelPlay: ctrl.cancelPress,
    mayInspect: () => ctrl.model.interaction().pendingPromotion === null,
    mayHold: () => mayHoldPress(ctrl) || !ctrl.model.interaction().interactive,
    readOnly: () => !ctrl.model.interaction().interactive,
    rewind: () => {
      const press = ctrl.session.state();
      return press.kind === 'press' && press.square === args.props.lastFrom;
    },
    browse: (direction) => args.props.onBrowse?.(direction),
    canBrowse: () => !!args.props.onBrowse,
    turn: args.props.turn,
    read: (point) => readAt(args, point),
    paint: (view) => paintView(args, view),
  };
}

/** Magnifies its playable board around the inspection gesture. While magnified,
 * the surface is inert so reading or panning it cannot submit a move. */
export function ChessBoardInspection(
  props: TravelProps & {
    readonly fixed: boolean;
    readonly children: JSX.Element;
  }
) {
  const timers = useTimers();
  const [inspecting, setInspecting] = createSignal(false);
  const [square, setSquare] = createSignal<Square | null>(null);
  let gesture: InspectionGesture | undefined;
  let surface: HTMLDivElement | undefined;
  const bind = (viewport: HTMLDivElement) => {
    gesture = new InspectionGesture(
      viewport,
      inspectionOptions({
        props,
        timers,
        viewport,
        surface: () => surface,
        setSquare: (value) => setSquare(value),
        setInspecting: (value) => setInspecting(value),
      })
    );
  };
  onCleanup(() => gesture?.dispose());
  return (
    <div
      ref={bind}
      class={[styles['viewport'], { [styles['fixed'] ?? '']: props.fixed }]}
      tabindex={-1}
      data-chess-inspection={inspecting() ? 'magnified' : 'fit'}
    >
      <div ref={surface} class={styles['surface']}>
        {props.children}
      </div>
      <Show when={inspecting()}>
        <div data-chess-fit="" class={styles['fit']}>
          <Show when={square()}>
            {(at) => (
              <span class={styles['readout']} aria-live="polite">
                {squareName(at(), props.ctrl.model.game().position)}
              </span>
            )}
          </Show>
          <Button
            size="sm"
            title={<Trans>Fit board</Trans>}
            onClick={() => gesture?.fit()}
          />
        </div>
      </Show>
    </div>
  );
}
