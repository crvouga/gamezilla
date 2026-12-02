import { ChessGame } from '@pkgs/chess-board-core-shared-ts/game';
import type {
  BoardOrientation,
  Square,
} from '@pkgs/chess-board-core-shared-ts/types';
import type { MotionPolicy } from '@pkgs/chess-board-root-shared-ts/board-motion';
import { resolveMotionPolicy } from '@pkgs/chess-board-root-shared-ts/board-motion';
import {
  defaultBoardTheme,
  mergeBoardTheme,
} from '@pkgs/chess-board-root-shared-ts/board-theme';
import type { ChessBoardProps } from '@pkgs/chess-board-root-shared-ts/chess-board-types';
import { defaultCursorSquare } from '@pkgs/chess-board-root-shared-ts/keyboard-nav';
import type { PieceAnimator } from '@pkgs/chess-board-root-shared-ts/piece-animator';
import { createPieceAnimator } from '@pkgs/chess-board-root-shared-ts/piece-animator';
import {
  createHoverSquare,
  createPieceDrag,
} from '@pkgs/chess-board-root-shared-ts/piece-drag';
import type { PointerSession } from '@pkgs/chess-board-root-shared-ts/pointer-session';
import { createPointerSession } from '@pkgs/chess-board-root-shared-ts/pointer-session';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { HapticsPort } from '@pkgs/device-shared-ts/haptics';
import { observeElementResize } from '@pkgs/ui-root-client-ts/observe-element-resize';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
} from 'solid-js';
import { watchBoardInput } from './board-input-lifecycle';
import { useBoardMotionEnvironment } from './board-motion-context';
import styles from './chess-board/chess-board.module.css';
import { createBoardKeyHandler } from './chess-board-keys';
import figures from './chess-board-pieces/figures.module.css';
import { BoardPointer } from './chess-board-pointer';
import { createChessBoardSounds } from './chess-board-sounds';
import type { UserShapes } from './chess-board-user-shapes';
import { createUserShapes } from './chess-board-user-shapes';
import type { ChessBoardModel } from './create-chess-board-model';
import { createChessBoardModel } from './create-chess-board-model';

export type BoardController = {
  readonly model: ChessBoardModel;
  readonly session: PointerSession;
  readonly animator: PieceAnimator;
  readonly setHost: (el: HTMLElement) => void;
  readonly setHover: (el: HTMLElement) => void;
  readonly boardPx: Accessor<number>;
  readonly cursor: Accessor<Square>;
  readonly orientation: Accessor<BoardOrientation>;
  readonly motion: Accessor<MotionPolicy>;
  readonly theme: Accessor<ReturnType<typeof mergeBoardTheme>>;
  readonly userShapes: UserShapes;
  readonly arrows: Accessor<ReturnType<UserShapes['arrows']>>;
  readonly cancelPress: () => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly activateSquare: (square: Square) => void;
  readonly onSquareFocus: (square: Square) => void;
  readonly focusSquare: (square: Square) => void;
};

const ELEMENT_LAYOUT_EVENT = 'ui-testing:element-layout';

export function normalizeBoardSize(width: number): number {
  return Number.isFinite(width) && width > 0 ? width : 0;
}

function useBoardPx(
  el: Accessor<HTMLElement | undefined>,
  sizeProp: Accessor<number | undefined>
): Accessor<number> {
  const [measured, setMeasured] = createSignal(0);
  createEffect(
    () => ({ fixed: sizeProp(), node: el() }),
    ({ fixed, node }) => {
      if (fixed !== undefined) {
        setMeasured(normalizeBoardSize(fixed));
        return;
      }
      if (node === undefined) return;
      const apply = (width: number): void => {
        setMeasured(normalizeBoardSize(width));
      };
      apply(node.offsetWidth || node.getBoundingClientRect().width);
      const onLayout = (): void => {
        apply(node.offsetWidth || node.getBoundingClientRect().width);
      };
      const stopResize = observeElementResize(node, (entry) => {
        apply(
          entry?.borderBoxSize[0]?.inlineSize ??
            (entry?.contentRect.width ?? 0) + 2 * node.clientLeft
        );
      });
      node.addEventListener(ELEMENT_LAYOUT_EVENT, onLayout);
      return () => {
        stopResize();
        node.removeEventListener(ELEMENT_LAYOUT_EVENT, onLayout);
      };
    }
  );
  return () => {
    const fixed = sizeProp();
    if (fixed !== undefined) return normalizeBoardSize(fixed);
    return measured();
  };
}

function createUserShapesFor(props: ChessBoardProps): UserShapes {
  return createUserShapes({
    onChange: (shapes) => {
      props.onUserArrowsChange?.(
        shapes.flatMap((s) =>
          s.kind === 'arrow'
            ? [
                {
                  from: s.from,
                  to: s.to,
                  color: s.color,
                  ...(s.id !== undefined ? { id: s.id } : {}),
                },
              ]
            : []
        )
      );
    },
  });
}

function createMotion(props: ChessBoardProps) {
  const env = useBoardMotionEnvironment();
  const motion = createMemo(() =>
    resolveMotionPolicy({
      enabled: props.animations !== false,
      durationMs: props.animationDurationMs,
      prefersReducedMotion: env.prefersReducedMotion(),
      lowEnd: env.lowEnd,
      canAnimate: env.animate !== null && !env.hidden(),
    })
  );
  const animator = createPieceAnimator({
    animate: () => (untrack(env.hidden) ? null : env.animate),
    paintedTransform: env.paintedTransform,
  });
  createEffect(
    () => motion().slides,
    (slides) => {
      if (!slides) animator.dispose();
    }
  );
  onCleanup(animator.dispose);
  return { motion, animator, hidden: env.hidden };
}

function createModel(args: {
  props: ChessBoardProps;
  motion: Accessor<MotionPolicy>;
  timers: Timers;
  boardPx: Accessor<number>;
  onIllegal: () => void;
}): ChessBoardModel {
  const { props, motion, timers, onIllegal } = args;
  return createChessBoardModel({
    game: untrack(() => new ChessGame(props.fen)),
    fen: () => props.fen,
    fenSyncKey: () => props.fenSyncKey,
    interactive: () =>
      props.interactive !== false &&
      args.boardPx() >= 196 &&
      args.boardPx() <= 16384,
    animated: () => motion().slides,
    moveDurationMs: () => motion().durationMs,
    onMove: (m) => props.onMove?.(m),
    onIllegal,
    sounds: createChessBoardSounds(() => props.sound !== false),
    soundEnabled: () => props.sound !== false,
    orientation: () => props.orientation ?? 'white',
    timers,
    premoves: () => props.premoves === true,
    autoPromoteQueen: () => props.autoPromoteQueen === true,
    playerColor: () =>
      props.premoves === true
        ? (props.orientation ?? 'white') === 'white'
          ? 'w'
          : 'b'
        : null,
  });
}

type Input = {
  readonly setHover: (el: HTMLElement) => void;
  readonly cursor: Accessor<Square>;
  readonly setCursor: (square: Square) => void;
  readonly cancelPress: () => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
};

type InputParts = Pick<
  BoardController,
  'model' | 'session' | 'animator' | 'boardPx' | 'orientation' | 'motion'
> & {
  readonly userShapes: UserShapes;
  readonly setTouch: (t: boolean) => void;
  readonly hidden: Accessor<boolean>;
};

function createBoardPointer(args: {
  readonly props: ChessBoardProps;
  readonly parts: InputParts;
  readonly haptics: HapticsPort;
  readonly hoverEl: Accessor<HTMLElement | undefined>;
  readonly setCursor: (square: Square) => void;
}): BoardPointer {
  const { props, parts } = args;
  const drag = createPieceDrag({
    piece: `${styles['piece']} ${figures['figure']}`,
    avatar: styles['avatar'] ?? '',
    avatarTouch: styles['avatarTouch'] ?? '',
    lifted: styles['lifted'] ?? '',
  });
  onCleanup(drag.dispose);
  return new BoardPointer({
    boardPx: () => untrack(parts.boardPx),
    orientation: () => untrack(parts.orientation),
    enableUserArrows: () => untrack(() => props.enableUserArrows === true),
    session: parts.session,
    actions: parts.model.actions,
    userShapes: parts.userShapes,
    setCursor: args.setCursor,
    drag,
    hover: createHoverSquare(args.hoverEl, styles['hoverTouch'] ?? ''),
    animator: parts.animator,
    motion: () => untrack(parts.motion),
    haptics: args.haptics,
    dragActiveClass: styles['dragActive'] ?? '',
    setTouch: parts.setTouch,
  });
}

function createInput(args: {
  readonly props: ChessBoardProps;
  readonly host: Accessor<HTMLElement | undefined>;
  readonly parts: InputParts;
  readonly haptics: HapticsPort;
}): Input {
  const { props, parts } = args;
  const [hoverEl, setHover] = createSignal<HTMLElement | undefined>();
  const [cursor, setCursor] = createSignal(
    defaultCursorSquare(untrack(parts.orientation))
  );
  const pointer = createBoardPointer({
    props,
    parts,
    haptics: args.haptics,
    hoverEl,
    setCursor,
  });
  watchBoardInput(props, parts, pointer);
  createEffect(
    () => args.host(),
    (node) => (node === undefined ? undefined : pointer.attach(node))
  );
  const onKeyDown = createBoardKeyHandler({
    host: args.host,
    orientation: parts.orientation,
    session: parts.session,
    cursor,
    setCursor,
    clearAnnotations: parts.userShapes.clear,
    cancel: () => {
      pointer.cancelPress();
      parts.userShapes.abort();
      parts.model.actions.cancelAll();
    },
  });
  return {
    setHover,
    cursor,
    setCursor,
    onKeyDown,
    cancelPress: () => pointer.cancelPress(),
  };
}

type CoreParts = {
  readonly host: Accessor<HTMLElement | undefined>;
  readonly setHost: (el: HTMLElement) => void;
  readonly boardPx: Accessor<number>;
  readonly motion: Accessor<MotionPolicy>;
  readonly animator: PieceAnimator;
  readonly hidden: Accessor<boolean>;
  readonly model: ChessBoardModel;
  readonly session: PointerSession;
  readonly userShapes: UserShapes;
  readonly setTouch: (t: boolean) => void;
};

function createCoreParts(args: {
  readonly props: ChessBoardProps;
  readonly timers: Timers;
  readonly haptics: HapticsPort;
}): CoreParts {
  const [host, setHost] = createSignal<HTMLElement | undefined>();
  const boardPx = useBoardPx(host, () => args.props.size);
  const { motion, animator, hidden } = createMotion(args.props);
  let touch = false;
  const model = createModel({
    props: args.props,
    motion,
    timers: args.timers,
    boardPx,
    onIllegal: () => {
      if (touch) args.haptics.error();
    },
  });
  const session = createPointerSession(model.actions);
  const userShapes = createUserShapesFor(args.props);
  return {
    host,
    setHost,
    boardPx,
    motion,
    animator,
    hidden,
    model,
    session,
    userShapes,
    setTouch: (next) => {
      touch = next;
    },
  };
}

/** Square-level entry points for clicks, keyboard focus and programmatic focus. */
function createSquareActions(
  core: CoreParts,
  input: Input
): Pick<BoardController, 'activateSquare' | 'onSquareFocus' | 'focusSquare'> {
  return {
    activateSquare: (square) => {
      input.setCursor(square);
      core.userShapes.clear();
      core.session.down(square);
      core.session.up(square);
    },
    onSquareFocus: input.setCursor,
    focusSquare: (square) => {
      input.setCursor(square);
      core
        .host()
        ?.querySelector<HTMLElement>(`[data-square="${square}"]`)
        ?.focus();
    },
  };
}

export function createBoardController(args: {
  readonly props: ChessBoardProps;
  readonly timers: Timers;
  readonly haptics: HapticsPort;
}): BoardController {
  const props = args.props;
  const core = createCoreParts(args);
  const orientation = () => props.orientation ?? 'white';
  const input = createInput({
    props,
    host: core.host,
    haptics: args.haptics,
    parts: {
      model: core.model,
      session: core.session,
      animator: core.animator,
      boardPx: core.boardPx,
      orientation,
      motion: core.motion,
      hidden: core.hidden,
      userShapes: core.userShapes,
      setTouch: core.setTouch,
    },
  });
  const theme = createMemo(() =>
    mergeBoardTheme(defaultBoardTheme(), props.theme)
  );
  const arrows = createMemo(() => [
    ...(props.arrows ?? []),
    ...core.userShapes.arrows(),
  ]);
  return {
    model: core.model,
    session: core.session,
    animator: core.animator,
    setHost: core.setHost,
    setHover: input.setHover,
    boardPx: core.boardPx,
    cursor: input.cursor,
    orientation,
    motion: core.motion,
    theme,
    userShapes: core.userShapes,
    arrows,
    onKeyDown: input.onKeyDown,
    cancelPress: input.cancelPress,
    ...createSquareActions(core, input),
  };
}
