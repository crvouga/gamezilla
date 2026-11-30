import '@libs/harness-ts/preload';

import { expect, test } from 'bun:test';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { turnSoundsOff } from '@libs/runtime-harness-ts/app-settings';
import {
  changeAvailableSpace,
  layoutControlsReachable,
  layoutPlaceAndPreferences,
  saveLayoutPreferences,
} from '@libs/runtime-harness-ts/device-layout';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { openHarness } from './open-app-harness';

// regression: settings-navigation-assumes-compact-back
// regression: tablet-settings-default-timeout
// Match this package's full-composition integration timeout (the party review
// contract); each UI operation still has its unchanged 15-second deadline.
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

/** The 1180×820 tablet's About screen offers global chrome, not compact back controls. */
function tabletOnAbout() {
  let path = '/more/about';
  let menu = false;
  let muted = false;
  const visible = (id: string): boolean =>
    id === Handles.statusCurrentUser ||
    (id === Handles.globalMenuSettings && menu) ||
    (path === '/more' &&
      [Handles.settingsAbout, Handles.settingsSound].some(
        (entry) => entry === id
      )) ||
    (path === '/more/sound' && id === Handles.soundEffectsSwitch);
  const requireVisible = (id: string): void => {
    if (!visible(id)) throw new Error(`${id} is not offered at ${path}`);
  };
  const ui = {
    get: (id: string) => ({
      attribute: async (name: string) => {
        if (id === Handles.soundEffectsSwitch && name === 'aria-checked')
          return String(!muted);
        return id === Handles.statusCurrentUser && name === 'aria-expanded'
          ? String(menu)
          : null;
      },
      isVisible: async () => visible(id),
      tap: async () => {
        requireVisible(id);
        if (id === Handles.statusCurrentUser) menu = true;
        if (id === Handles.globalMenuSettings) {
          path = '/more';
          menu = false;
        }
        if (id === Handles.settingsSound) path = '/more/sound';
        if (id === Handles.soundEffectsSwitch) muted = true;
      },
      expect: { visible: async () => requireVisible(id) },
    }),
  };
  const s = {
    actors: new Map([['alice', { ui, currentPath: async () => path }]]),
    session: { waitForIdle: async () => {} },
  } as unknown as ProductHarness;
  return { s, muted: () => muted };
}

// regression: tablet-settings-compact-navigation-detour
test('the settings harness can leave tablet About through the global menu', async () => {
  const tablet = tabletOnAbout();
  await Promise.resolve(turnSoundsOff.act(tablet.s, 'alice'));
  expect(tablet.muted()).toBe(true);
});
