import type { Accessor } from 'solid-js';
import { SCREEN_MAX_WIDTH, type ScreenMeasure } from './screen-base-types';
import { useLayoutMode } from './use-layout-mode';

export type ResolvedScreenMeasure = {
  maxWidth: string | undefined;
  centered: boolean;
};

export function useScreenMeasure(
  measure: () => ScreenMeasure | undefined
): Accessor<ResolvedScreenMeasure> {
  const mode = useLayoutMode();
  return () => {
    const m = measure();
    if (m === undefined) return { maxWidth: undefined, centered: false };
    if (mode() === 'compact') {
      return { maxWidth: SCREEN_MAX_WIDTH[m], centered: true };
    }
    return m === 'prose'
      ? { maxWidth: SCREEN_MAX_WIDTH.prose, centered: true }
      : { maxWidth: undefined, centered: false };
  };
}
