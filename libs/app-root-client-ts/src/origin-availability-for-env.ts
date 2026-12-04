import type { OriginAvailability } from '@pkgs/http-client-shared-ts/origin-availability';
import { createAlwaysAvailableOrigin } from '@pkgs/http-client-shared-ts/origin-availability';

const availabilityByEnv = new WeakMap<object, OriginAvailability>();

export function setOriginAvailability(
  env: object,
  availability: OriginAvailability
): void {
  availabilityByEnv.set(env, availability);
}

export function originAvailabilityFor(env: object): OriginAvailability {
  return availabilityByEnv.get(env) ?? createAlwaysAvailableOrigin();
}
