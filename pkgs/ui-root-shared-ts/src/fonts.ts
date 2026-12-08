import { readFontStack, readGroup } from './design-tokens';
import designTokens from './design-tokens.json' with { type: 'json' };
import { fontWeight } from './scale';

const { font } = designTokens;

export { DISPLAY_FONT_PRELOAD_PATTERN } from './colors-types';

export type FontStacks = {
  sans: string;
  display: string;
  mono: string;
};

export const fonts: FontStacks = readGroup({}, font.family, readFontStack);

export const OPENING_FONT_WAIT_MS = 400;

export type OpeningTimers<Handle = unknown> = {
  readonly setTimeout: (fn: () => void, ms: number) => Handle;
  readonly clearTimeout: (id: Handle) => void;
};

type OpeningFonts = Pick<FontFaceSet, 'load' | 'ready'> & {
  readonly check?: FontFaceSet['check'];
};

function openingFontSpecs(): readonly string[] {
  return [
    ...Object.values(fontWeight).map(
      (weight) => `${weight} 16px ${fonts.sans}`
    ),
    `${fontWeight.semibold} 16px ${fonts.display}`,
  ];
}

function allFontsLoaded(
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
}): (() => void) | undefined {
  if (options.fonts === undefined) {
    options.finish();
    return undefined;
  }
  const faces = options.fonts;
  const specs = openingFontSpecs();
  if (allFontsLoaded(faces, specs)) {
    options.finish();
    return undefined;
  }
  let cancelled = false;
  const finish = (): void => {
    if (!cancelled) options.finish();
  };
  const requested = specs.map((spec) => faces.load(spec));
  const giveUp = options.timers.setTimeout(finish, OPENING_FONT_WAIT_MS);
  const finishAndStopWaiting = (): void => {
    options.timers.clearTimeout(giveUp);
    finish();
  };
  void Promise.allSettled(requested).then(
    finishAndStopWaiting,
    finishAndStopWaiting
  );
  return () => {
    cancelled = true;
    options.timers.clearTimeout(giveUp);
  };
}
