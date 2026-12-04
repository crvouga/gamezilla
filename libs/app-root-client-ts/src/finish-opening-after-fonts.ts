import type { Timers } from '@pkgs/clock-shared-ts/types';
import { fonts as fontStacks } from '@pkgs/ui-root-shared-ts/fonts';
import { fontWeight } from '@pkgs/ui-root-shared-ts/scale';

type OpeningFonts = Pick<FontFaceSet, 'load' | 'ready'> & {
  readonly check?: FontFaceSet['check'];
};

export const OPENING_FONT_WAIT_MS = 400;

function bodyFontSpecs(): readonly string[] {
  return Object.values(fontWeight).map(
    (weight) => `${weight} 16px ${fontStacks.sans}`
  );
}

function allBodyFontsLoaded(
  faces: OpeningFonts,
  specs: readonly string[]
): boolean {
  if (typeof faces.check !== 'function') return false;
  return specs.every((spec) => faces.check?.(spec) === true);
}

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
  const specs = bodyFontSpecs();
  void faces
    .load(`${fontWeight.semibold} 16px ${fontStacks.display}`)
    .then(undefined, () => undefined);
  if (allBodyFontsLoaded(faces, specs)) {
    options.finish();
    return;
  }
  let cancelled = false;
  const finish = (): void => {
    if (!cancelled) options.finish();
  };
  const body = specs.map((spec) => faces.load(spec));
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
