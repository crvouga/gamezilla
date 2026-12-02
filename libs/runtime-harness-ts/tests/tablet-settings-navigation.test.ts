import '@libs/harness-ts/preload';

import { expect, test } from 'bun:test';
import { openAddress } from '@libs/runtime-harness-ts/app-lifecycle';
import { turnSoundsOff } from '@libs/runtime-harness-ts/app-settings';
import {
  changeAvailableSpace,
  layoutControlsReachable,
  layoutPlaceAndPreferences,
  saveLayoutPreferences,
} from '@libs/runtime-harness-ts/device-layout';
import { openHarness } from './open-app-harness';

// regression: settings-navigation-assumes-compact-back
// regression: tablet-settings-default-timeout
test('tablet settings keep preferences without a compact back button', async () => {
  await using s = await openHarness();
  await s.apply(changeAvailableSpace, 'alice', 1180, 820);
  await s.apply(saveLayoutPreferences, 'alice');
  const before = await s.read(layoutPlaceAndPreferences, 'alice');
  expect(before.place).toBe('/more');
  expect(before.sounds).toBe(false);
  await s.apply(changeAvailableSpace, 'alice', 820, 1180);
  expect(await s.read(layoutPlaceAndPreferences, 'alice')).toEqual(before);
  expect(await s.read(layoutControlsReachable, 'alice')).toBe(true);
}, 240_000);

// regression: tablet-settings-compact-navigation-detour
test('the settings harness can leave tablet About through the global menu', async () => {
  await using s = await openHarness();
  await s.apply(changeAvailableSpace, 'alice', 1180, 820);
  await s.apply(openAddress, 'alice', '/more/about');
  await s.apply(turnSoundsOff, 'alice');
  expect((await s.read(layoutPlaceAndPreferences, 'alice')).sounds).toBe(false);
}, 240_000);
