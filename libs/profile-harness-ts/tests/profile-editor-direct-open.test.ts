import '@libs/harness-ts/preload';

import { expect, test } from 'bun:test';
import { setAvatarSeed } from '@libs/profile-harness-ts/profile-actions';
import {
  openProfileAddress,
  pressProfileControl,
  profileAddress,
  profileEditShown,
} from '@libs/profile-harness-ts/profile-direct-open';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { openHarness } from './open-profile-harness';

/**
 * A profile editor opened by its address (a pasted link, a reload) has no
 * screen behind it in the app. Each way out still has to leave.
 */
const WAYS_OUT = [
  { address: '/profile/avatar', control: Handles.navBack },
  { address: '/profile/avatar', control: Handles.profileAvatarCancel },
  { address: '/profile/handle', control: Handles.navBack },
  { address: '/profile/handle', control: Handles.profileUsernameCancel },
] as const;

for (const { address, control } of WAYS_OUT) {
  // regression: profile-editor-direct-open-dead-end
  test(`${control} leaves ${address} for Edit profile when the address was opened directly`, async () => {
    await using s = await openHarness();
    await s.apply(openProfileAddress, 'alice', address);
    expect(await s.read(profileAddress, 'alice')).toBe(address);
    await s.apply(pressProfileControl, 'alice', control);
    expect(await s.read(profileAddress, 'alice')).toBe('/profile/edit');
    expect(await s.read(profileEditShown, 'alice')).toBe(true);
  }, 240_000);
}

// regression: profile-editor-direct-open-dead-end
test('discarding avatar changes leaves a directly opened avatar editor for Edit profile', async () => {
  await using s = await openHarness();
  await s.apply(openProfileAddress, 'alice', '/profile/avatar');
  await s.apply(setAvatarSeed, 'alice', 'never-saved-seed');
  await s.apply(pressProfileControl, 'alice', Handles.profileAvatarCancel);
  expect(await s.read(profileAddress, 'alice')).toBe('/profile/avatar');
  await s.apply(
    pressProfileControl,
    'alice',
    Handles.profileAvatarDiscardConfirm
  );
  expect(await s.read(profileAddress, 'alice')).toBe('/profile/edit');
  expect(await s.read(profileEditShown, 'alice')).toBe(true);
}, 240_000);
