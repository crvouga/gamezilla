import { readFontStack, readGroup } from './design-tokens';
import { font } from './design-tokens.json';
import { fontWeight } from './scale';

export type FontStacks = {
  sans: string;
  display: string;
  mono: string;
};

export const fonts: FontStacks = readGroup({}, font.family, readFontStack);

export const DISPLAY_FONT_PRELOAD_PATTERN = /fredoka-latin-wght-normal/;

export const OPENING_FONT_WAIT_MS = 400;

export type OpeningTimers<Handle = unknown> = {
  readonly setTimeout: (fn: () => void, ms: number) => Handle;
  readonly clearTimeout: (id: Handle) => void;
};

type OpeningFonts = Pick<FontFaceSet, 'load' | 'ready'> & {
  readonly check?: FontFaceSet['check'];
};

function bodyFontSpecs(): readonly string[] {
  return Object.values(fontWeight).map(
    (weight) => `${weight} 16px ${fonts.sans}`
  );
}

function allBodyFontsLoaded(
  faces: OpeningFonts,
  specs: readonly string[]
): boolean {
  if (typeof faces.check !== 'function') return false;
  return specs.every((spec) => faces.check?.(spec) === true);
}

export function finishOpeningAfterFonts<Handle>(options: {
  readonly fonts: OpeningFonts | undefined;
  readonly timers: OpeningTimers<Handle>;
  readonly finish: () => void;
}): void | (() => void) {
  if (options.fonts === undefined) {
    options.finish();
    return;
  }
  const faces = options.fonts;
  const specs = bodyFontSpecs();
  void faces
    .load(`${fontWeight.semibold} 16px ${fonts.display}`)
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
