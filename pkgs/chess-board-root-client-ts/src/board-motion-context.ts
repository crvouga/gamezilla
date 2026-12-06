// @io-wall-ok platform
import type {
  AnimateTransform,
  BoardMotionEnvironment,
} from '@pkgs/chess-board-root-shared-ts/board-motion';
import { isLowEndDevice } from '@pkgs/chess-board-root-shared-ts/board-motion';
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

function reducedMotionSignal(): () => boolean {
  const mq =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  const [reduced, setReduced] = createSignal(mq?.matches === true);
  if (mq !== null) {
    const onChange = (): void => {
      setReduced(mq.matches);
    };
    mq.addEventListener('change', onChange);
    onCleanup(() => mq.removeEventListener('change', onChange));
  }
  return reduced;
}

function hiddenSignal(): () => boolean {
  const [hidden, setHidden] = createSignal(
    document.visibilityState === 'hidden'
  );
  const onChange = (): void => {
    setHidden(document.visibilityState === 'hidden');
  };
  document.addEventListener('visibilitychange', onChange);
  onCleanup(() => document.removeEventListener('visibilitychange', onChange));
  return hidden;
}

export function createWallMotionEnvironment(
  reducedMotion?: () => boolean
): BoardMotionEnvironment {
  return {
    animate: webAnimate(),
    prefersReducedMotion: reducedMotion ?? reducedMotionSignal(),
    lowEnd: isLowEndDevice(globalThis.navigator),
    hidden: hiddenSignal(),
    paintedTransform: (element) =>
      element.ownerDocument.defaultView?.getComputedStyle(element).transform ??
      '',
  };
}

export function useBoardMotionEnvironment(): BoardMotionEnvironment {
  const existing = useContext(BoardMotionContext);
  if (existing !== null) return existing;
  return createWallMotionEnvironment(useOptionalReducedMotion());
}
