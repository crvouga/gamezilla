import type { JSX } from '@solidjs/web';

export type AbsentReason =
  | 'floating'
  | 'trailing'
  | 'invisible'
  | 'unknown-until-arrival';

export function AbsentWhilePending(_props: {
  readonly reason: AbsentReason;
}): JSX.Element {
  return null;
}
