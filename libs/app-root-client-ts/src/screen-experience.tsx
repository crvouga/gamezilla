// @io-wall-ok timers dynamic
import { createScreenExperience } from '@libs/app-env-client-ts/browser-boundaries';
import { useClock } from '@pkgs/clock-client-ts/solid';
import { useBeforeLeave, useIsRouting, useLocation } from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import { createEffect, onCleanup } from 'solid-js';
import {
  assertRouteTransitionBudget,
  monotonicPerfNow,
} from './perf-assertions';

type Frames = {
  readonly request: (run: () => void) => number;
  readonly cancel: (handle: number) => void;
};

function displayFrames(): Frames | null {
  const view = globalThis;
  const request = view.requestAnimationFrame;
  const cancel = view.cancelAnimationFrame;
  if (request === undefined || cancel === undefined) return null;
  return {
    request: (run) => request.call(globalThis, run),
    cancel: (handle) => cancel.call(globalThis, handle),
  };
}

function useScreenExperience(frames: Frames): void {
  const location = useLocation();
  const routing = useIsRouting();
  const screens = createScreenExperience(useClock().now);
  let frame: number | null = null;
  let leaveWallMs: number | null = null;
  useBeforeLeave(() => {
    leaveWallMs = monotonicPerfNow();
    screens.leaving();
  });
  createEffect(
    () => ({ path: location.pathname, settled: !routing() }),
    ({ path, settled }) => {
      if (!settled) return;
      if (frame !== null) frames.cancel(frame);
      frame = frames.request(() => {
        frame = null;
        if (leaveWallMs !== null) {
          const elapsedMs = monotonicPerfNow() - leaveWallMs;
          leaveWallMs = null;
          assertRouteTransitionBudget(elapsedMs, path);
        }
        screens.shown(path);
      });
    }
  );
  onCleanup(() => {
    if (frame !== null) frames.cancel(frame);
  });
}

export function ScreenExperience(): JSX.Element {
  const frames = displayFrames();
  if (frames !== null) useScreenExperience(frames);
  return null;
}
