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
  const loads = [
    ...Object.values(fontWeight).map((weight) =>
      faces.load(`${weight} 16px ${fontStacks.sans}`)
    ),
    faces.load(`${fontWeight.semibold} 16px ${fontStacks.display}`),
  ];
  void Promise.allSettled(loads)
    .then(() => faces.ready)
    .then(finish, finish);
  return () => {
    cancelled = true;
  };
}
