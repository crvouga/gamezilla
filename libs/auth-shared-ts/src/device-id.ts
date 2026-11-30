import { assertUuid } from '@pkgs/uuid-shared-ts/uuid';

export function assertDeviceId(value: unknown): asserts value is string {
  assertUuid(value, 'deviceId must be a valid UUID');
}
