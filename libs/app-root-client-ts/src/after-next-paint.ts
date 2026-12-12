import type { AnimationFramePort } from '@libs/app-env-client-ts/client-env';
import type { Timers } from '@pkgs/clock-shared-ts/types';

const PAINT_FALLBACK_MS = 50;

export function afterNextPaint(
  timers: Timers,
  frames: AnimationFramePort
): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      timers.setTimeout(resolve, 0);
    };
    frames.request(finish);
    timers.setTimeout(finish, PAINT_FALLBACK_MS);
  });
}
