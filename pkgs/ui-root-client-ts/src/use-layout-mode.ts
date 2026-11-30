import type { BreakpointName } from '@pkgs/ui-root-shared-ts/breakpoints';
import type { Accessor } from 'solid-js';
import { useThemeLayout } from './theme-context/index';

export type LayoutMode = 'compact' | 'wide';

export function getLayoutMode(breakpoint: BreakpointName): LayoutMode {
  if (breakpoint === 'desktop') {
    return 'wide';
  }
  return 'compact';
}

export function useLayoutMode(): Accessor<LayoutMode> {
  const layout = useThemeLayout();
  return () => getLayoutMode(layout.breakpoint());
}
