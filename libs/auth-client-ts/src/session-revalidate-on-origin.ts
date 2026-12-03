import type { OriginAvailabilityPhase } from '@pkgs/http-client-shared-ts/origin-availability';

export type OriginRevalidate = {
  readonly sawUnavailable: boolean;
  readonly revalidate: boolean;
};

export function originRevalidate(
  sawUnavailable: boolean,
  phase: OriginAvailabilityPhase
): OriginRevalidate {
  if (phase === 'unavailable') {
    return { sawUnavailable: true, revalidate: false };
  }
  if (phase === 'available' && sawUnavailable) {
    return { sawUnavailable: false, revalidate: true };
  }
  return { sawUnavailable, revalidate: false };
}
