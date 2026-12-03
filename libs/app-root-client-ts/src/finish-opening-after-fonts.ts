import type { Timers } from '@pkgs/clock-shared-ts/types';
import { fonts as fontStacks } from '@pkgs/ui-root-shared-ts/fonts';
import { fontWeight } from '@pkgs/ui-root-shared-ts/scale';

type OpeningFonts = Pick<FontFaceSet, 'load' | 'ready'>;

export const OPENING_FONT_WAIT_MS = 2500;

export function finishOpeningAfterFonts(options: {
  readonly fonts: OpeningFonts | undefined;
  readonly timers: Timers;
  readonly finish: () => void;
}): void | (() => void) {
  if (options.fonts === undefined) {
    options.finish();
    return;
  }
  const faces = options.fonts;
  let cancelled = false;
  const finish = (): void => {
    if (!cancelled) options.finish();
  };
  const body = Object.values(fontWeight).map((weight) =>
    faces.load(`${weight} 16px ${fontStacks.sans}`)
  );
  void faces
    .load(`${fontWeight.semibold} 16px ${fontStacks.display}`)
    .then(undefined, () => undefined);
  const giveUp = options.timers.setTimeout(finish, OPENING_FONT_WAIT_MS);
  const finishAndStopWaiting = (): void => {
    options.timers.clearTimeout(giveUp);
    finish();
  };
  void Promise.allSettled(body).then(
    finishAndStopWaiting,
    finishAndStopWaiting
  );
  return () => {
    cancelled = true;
    options.timers.clearTimeout(giveUp);
  };
}
