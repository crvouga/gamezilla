import type { JSX } from '@solidjs/web';

/** Why a region may draw nothing while its data is pending without moving the page. */
export type AbsentReason =
  | 'floating'
  | 'trailing'
  | 'invisible'
  | 'unknown-until-arrival';

/**
 * The fallback for a region that is meant to be empty while its data is
 * pending. It says why that cannot move the page: it `floating` above the
 * flow, `trailing` with nothing after it, `invisible` (no markup of its own),
 * or its content is `unknown-until-arrival` and may turn out to be nothing.
 * The opening journey measures every screen, so a reason that is wrong
 * fails there.
 */
export function AbsentWhilePending(_props: {
  readonly reason: AbsentReason;
}): JSX.Element {
  return null;
}
