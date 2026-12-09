import { Handles } from '@libs/test-ids-shared-ts/handles';

import { actorUi, scenarioAction } from './actor-ui';
import {
  expectShellShown,
  minimizeSpace,
  openGlobalMenu,
  reachAccountMenu,
  spaceBarShown,
} from './driver-gestures';

const WAIT_MS = 15_000;

export const openSettings = scenarioAction({
  name: 'openSettings',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await openGlobalMenu(ui, Handles.globalMenuSettings, WAIT_MS);
    await ui.get(Handles.globalMenuSettings).tap({ timeoutMs: WAIT_MS });
    await ui.get(Handles.settingsSound).expect.visible({ timeoutMs: WAIT_MS });
  },
});

export const openAccount = scenarioAction({
  name: 'openAccount',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await (await reachAccountMenu(ui, WAIT_MS)).tap({ timeoutMs: WAIT_MS });
    await ui.get(Handles.globalMenuAccount).tap({ timeoutMs: WAIT_MS });
    await ui.get(Handles.tabSpaces).expect.hidden({ timeoutMs: WAIT_MS });
  },
});

export const focusActor = scenarioAction({
  name: 'focusActor',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await expectShellShown(ui, WAIT_MS);
  },
});

export const backToTabs = scenarioAction({
  name: 'backToTabs',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await expectShellShown(ui, WAIT_MS);
    const signInFailed = ui.get(Handles.authSignInFailed);
    if (await signInFailed.isVisible()) {
      throw new Error(
        `${actorId}'s sign-in failed: ${await signInFailed.text()}`
      );
    }
    for (let pops = 0; pops < 4; pops++) {
      if (await ui.get(Handles.tabProfile).isVisible()) break;
      if (await spaceBarShown(ui)) {
        await minimizeSpace(ui);
      } else if (await ui.get(Handles.spaceStoppedBack).isVisible()) {
        // A stopped space shows the space's own top bar, not the tab bar.
        await ui.get(Handles.spaceStoppedBack).tap({ timeoutMs: WAIT_MS });
      } else if (await ui.get(Handles.navBack).isVisible()) {
        await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
      } else break;
      await s.session.waitForIdle();
    }
    await ui.get(Handles.tabProfile).expect.visible({ timeoutMs: WAIT_MS });
  },
});

export const openTab = scenarioAction({
  name: 'openTab',
  act: async (s, actorId: string, tabTestId: string) => {
    const ui = await actorUi(s, actorId);
    await Promise.resolve(backToTabs.act(s, actorId));
    await ui.get(tabTestId).tap({ timeoutMs: WAIT_MS });
    await s.session.waitForIdle();
  },
});
