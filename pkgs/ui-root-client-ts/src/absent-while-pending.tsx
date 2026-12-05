import type { JSX } from '@solidjs/web';

export type AbsentReason =
  | 'floating'
  | 'trailing'
  | 'invisible'
  | 'unknown-until-arrival';

/**
 * Renders nothing while a value is pending and names why that moves no
 * content: it floats above the page, trails the content, is invisible, or
 * its place is unknown until it arrives. Anything that holds a place uses
 * `LoadingState` or `Spinner` instead.
 */
export function AbsentWhilePending(_props: {
  readonly reason: AbsentReason;
}): JSX.Element {
  return null;
}
