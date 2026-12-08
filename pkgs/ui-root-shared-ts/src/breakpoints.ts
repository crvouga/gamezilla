import { readGroup, readPx } from './design-tokens';
import { breakpoint as breakpointTokens } from './design-tokens.json';

export const breakpoint = readGroup({}, breakpointTokens, readPx);

export const BREAKPOINT_MIN_TABLET = breakpoint.md;

export const BREAKPOINT_MIN_DESKTOP = breakpoint.lg;

export type BreakpointName = 'mobile' | 'tablet' | 'desktop';

export function getBreakpoint(width: number): BreakpointName {
  if (width >= BREAKPOINT_MIN_DESKTOP) {
    return 'desktop';
  }
  if (width >= BREAKPOINT_MIN_TABLET) {
    return 'tablet';
  }
  return 'mobile';
}
