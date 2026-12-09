// @io-wall-ok platform
import type {
  AnimateTransform,
  BoardMotionEnvironment,
} from '@pkgs/chess-board-root-shared-ts/board-motion';
import { isLowEndDevice } from '@pkgs/chess-board-root-shared-ts/board-motion';
import {
  useOptionalVisibilityPort,
  type VisibilityPort,
} from '@pkgs/clock-client-ts/solid';
import { createMediaQuery } from '@pkgs/ui-root-client-ts/media-query';
import { useOptionalReducedMotion } from '@pkgs/ui-root-client-ts/theme-context';
import { easing } from '@pkgs/ui-root-shared-ts/motion';
import { createContext, createSignal, onCleanup, useContext } from 'solid-js';

const BoardMotionContext = createContext<BoardMotionEnvironment | null>(null);

export const BoardMotionProvider = BoardMotionContext;

const SLIDE_EASING = easing.standard;

function webAnimate(): AnimateTransform | null {
  if (typeof Element === 'undefined') return null;
  if (typeof Element.prototype.animate !== 'function') return null;
  return (element, from, to, durationMs) => {
    const animation = element.animate(
      [{ transform: from }, { transform: to }],
      { duration: durationMs, easing: SLIDE_EASING }
    );
    animation.finished.catch(() => undefined);
    return {
      cancel: () => animation.cancel(),
      onFinish: (callback) => {
        animation.onfinish = callback;
      },
    };
  };
}

function hiddenSignal(visibility?: VisibilityPort): () => boolean {
  if (visibility === undefined) return () => false;
  const [hidden, setHidden] = createSignal(!visibility.isVisible());
  const unsub = visibility.subscribe(() => {
    setHidden(!visibility.isVisible());
  });
  onCleanup(unsub);
  return hidden;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export function createWallMotionEnvironment(
  reducedMotion?: () => boolean,
  visibility?: VisibilityPort
): BoardMotionEnvironment {
  return {
    animate: webAnimate(),
    prefersReducedMotion:
      reducedMotion ?? createMediaQuery(REDUCED_MOTION_QUERY),
    lowEnd: isLowEndDevice(globalThis.navigator),
    hidden: hiddenSignal(visibility),
    paintedTransform: (element) =>
      element.ownerDocument.defaultView?.getComputedStyle(element).transform ??
      '',
  };
}

export function useBoardMotionEnvironment(): BoardMotionEnvironment {
  const existing = useContext(BoardMotionContext);
  if (existing !== null) return existing;
  return createWallMotionEnvironment(
    useOptionalReducedMotion(),
    useOptionalVisibilityPort()
  );
}
