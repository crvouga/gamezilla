import { fonts as fontStacks } from '@pkgs/ui-root-shared-ts/fonts';
import { fontWeight } from '@pkgs/ui-root-shared-ts/scale';

type OpeningFonts = Pick<FontFaceSet, 'load' | 'ready'>;

export function finishOpeningAfterFonts(options: {
  readonly fonts: OpeningFonts | undefined;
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
  // The display face is for titles. It keeps loading, and it does not hold
  // the first screen: titles already name a fallback in the stack.
  void faces
    .load(`${fontWeight.semibold} 16px ${fontStacks.display}`)
    .then(
      () => undefined,
      () => undefined
    );
  void Promise.allSettled(body).then(finish, finish);
  return () => {
    cancelled = true;
  };
}
