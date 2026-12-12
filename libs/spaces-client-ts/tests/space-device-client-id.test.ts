import { expect, test } from 'bun:test';
import {
  spaceDeviceClientId,
  spacePresenceClientId,
} from '@libs/spaces-device-shared-ts/space-presence-client-id';

test('a host out on the lobby screens is still the same controlling device', () => {
  for (const place of ['viewing', 'hosting-from-lobby'] as const)
    expect(spaceDeviceClientId(spacePresenceClientId('device-1', place))).toBe(
      'device-1'
    );
});
