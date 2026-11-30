import { readGroup, readPx } from './design-tokens';
import designTokens from './design-tokens.json' with { type: 'json' };

export const breakpoint = readGroup({}, designTokens.breakpoint, readPx);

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
