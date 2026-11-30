import {
  actorPage,
  keyboardElement,
  keyboardPlace,
  keyboardToStart,
  pressTab,
  tabTo,
} from '@libs/harness-ts/actor-page';
import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import {
  backToTabs,
  openSettings,
  openTab,
} from '@libs/harness-ts/shell-actions';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { sequentialFocusOrder } from '@pkgs/a11y-shared-ts/focus';
import {
  recordKeyboardBeforeSettings,
  recordKeyboardVisits,
  usesKeyboard,
} from './people';

const WAIT_MS = 15_000;

export const TAB_HANDLES = {
  spaces: Handles.tabSpaces,
  notifications: Handles.tabNotifications,
  profile: Handles.tabProfile,
} as const;

export type TabName = keyof typeof TAB_HANDLES;

function on(page: HTMLElement, testId: string): boolean {
  return keyboardElement(page)?.getAttribute('data-testid') === testId;
}

async function pressKey(
  s: ProductHarness,
  actorId: string,
  key: 'enter' | 'arrowDown'
): Promise<void> {
  const ui = await actorUi(s, actorId);
  await ui.key(key);
  await s.session.waitForIdle();
}

export const openTabAs = scenarioAction({
  name: 'openTabAs',
  act: async (s, actorId: string, tab: TabName) => {
    const handle = TAB_HANDLES[tab];
    if (!usesKeyboard(s, actorId)) {
      await Promise.resolve(openTab.act(s, actorId, handle));
      return;
    }
    await tabTo(s, actorId, handle);
    await pressKey(s, actorId, 'enter');
  },
});

async function chooseSettingsInMenu(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const page = await actorPage(s, actorId);
  await pollUntil(
    s,
    () => Promise.resolve(keyboardElement(page) === null ? null : true),
    { maxMs: WAIT_MS, description: 'the menu to take the keyboard' }
  );
  const items = page.querySelectorAll('[role="menuitem"]').length;
  for (let press = 0; press <= items; press += 1) {
    if (on(page, Handles.globalMenuSettings)) break;
    await pressKey(s, actorId, 'arrowDown');
  }
  await pressKey(s, actorId, 'enter');
}

export const openSettingsAs = scenarioAction({
  name: 'openSettingsAs',
  act: async (s, actorId: string) => {
    if (!usesKeyboard(s, actorId)) {
      await Promise.resolve(openSettings.act(s, actorId));
      return;
    }
    await tabTo(s, actorId, Handles.statusCurrentUser);
    const page = await actorPage(s, actorId);
    recordKeyboardBeforeSettings(s, actorId, keyboardPlace(page));
    await pressKey(s, actorId, 'enter');
    await chooseSettingsInMenu(s, actorId);
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.tabSpaces).expect.hidden({ timeoutMs: WAIT_MS });
  },
});

export const comeBackFromSettings = scenarioAction({
  name: 'comeBackFromSettings',
  act: async (s, actorId: string) => {
    if (!usesKeyboard(s, actorId)) {
      await Promise.resolve(backToTabs.act(s, actorId));
      return;
    }
    await tabTo(s, actorId, Handles.navBack);
    await pressKey(s, actorId, 'enter');
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.tabSpaces).expect.visible({ timeoutMs: WAIT_MS });
  },
});

export const moveKeyboardThroughPage = scenarioAction({
  name: 'moveKeyboardThroughPage',
  act: async (s, actorId: string) => {
    const page = await actorPage(s, actorId);
    keyboardToStart(page);
    const visits: string[] = [];
    const bound = 2 * (sequentialFocusOrder(page).length + 1);
    for (let press = 0; press < bound; press += 1) {
      await pressTab(s, page);
      const place = keyboardPlace(page);
      if (place === null) break;
      visits.push(place);
    }
    recordKeyboardVisits(s, actorId, visits);
  },
});
