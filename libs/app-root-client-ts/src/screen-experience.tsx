import { createScreenExperience } from '@libs/app-env-client-ts/browser-boundaries';
import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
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

function useScreenExperience(
  frames: Frames,
  isVisible: () => boolean,
  measureNow: () => number
): void {
  const location = useLocation();
  const routing = useIsRouting();
  const screens = createScreenExperience(useClock().now);
  let frame: number | null = null;
  let leaveWallMs: number | null = null;
  useBeforeLeave(() => {
    leaveWallMs = measureNow();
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
          const elapsedMs = measureNow() - leaveWallMs;
          leaveWallMs = null;
          assertRouteTransitionBudget(elapsedMs, path, isVisible);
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
  const env = useOptionalClientEnv();
  if (env !== undefined) {
    useScreenExperience(
      env.frame,
      () => env.lifecycle.isForeground(),
      monotonicPerfNow
    );
  }
  return null;
}
