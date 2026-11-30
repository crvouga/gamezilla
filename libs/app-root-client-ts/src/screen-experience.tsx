/** @jsxImportSource @solidjs/web */
/**
 * Times every screen change: from the app starting to leave a screen until
 * the first frame after the router finished showing the next one (its lazy
 * code loaded and its content committed). A screen this page has shown
 * before is a return to it. Hosts without display frames (test DOMs) time
 * nothing.
 */

import { createScreenExperience } from '@libs/app-env-client-ts/browser-boundaries';
import { useClock } from '@pkgs/clock-client-ts/solid';
import { useBeforeLeave, useIsRouting, useLocation } from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import { createEffect, onCleanup } from 'solid-js';

type Frames = {
  readonly request: (run: () => void) => number;
  readonly cancel: (handle: number) => void;
};

function displayFrames(): Frames | null {
  const view = globalThis as Partial<
    Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'>
  >;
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
  useBeforeLeave(() => screens.leaving());
  createEffect(
    () => ({ path: location.pathname, settled: !routing() }),
    ({ path, settled }) => {
      if (!settled) return;
      if (frame !== null) frames.cancel(frame);
      frame = frames.request(() => {
        frame = null;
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
