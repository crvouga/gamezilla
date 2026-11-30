import { NAMESPACE } from '@libs/product-identity-shared-ts/product-identity';
import { iosSimName } from './ios-sim-name';

export const SIM_PROJECT_SLUG = NAMESPACE;

const PROJECT_PREFIX = `${SIM_PROJECT_SLUG}-`;

export function isProjectSimName(name: string): boolean {
  return name.startsWith(PROJECT_PREFIX);
}

export function projectSimName(
  deviceTypeId: string,
  runtimeId: string
): string {
  return `${SIM_PROJECT_SLUG}-${iosSimName(deviceTypeId, runtimeId)}`;
}
