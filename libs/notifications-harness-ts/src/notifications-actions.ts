import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import {
  expectShellShown,
  minimizeSpace,
  spaceBarShown,
} from '@libs/harness-ts/driver-gestures';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { backToTabs } from '@libs/harness-ts/shell-actions';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const WAIT_MS = 10_000;

/** Tap the inbox tab: the person's notifications (or what a guest gets). */
export const openInbox = scenarioAction({
  name: 'openInbox',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await expectShellShown(ui, WAIT_MS);
    // From inside a space, or a screen stacked over the tabs, as a person
    // would: out of it first, to where the inbox tab is.
    if (!(await ui.get(Handles.tabNotifications).isVisible())) {
      if (await spaceBarShown(ui)) {
        await minimizeSpace(ui, WAIT_MS);
        await s.session.waitForIdle();
      }
      if (!(await ui.get(Handles.tabNotifications).isVisible()))
        await Promise.resolve(backToTabs.act(s, actorId));
    }
    await ui.get(Handles.tabNotifications).tap({ timeoutMs: WAIT_MS });
    await s.session.waitForIdle();
  },
});

/** Close the sign-in invitation a guest's inbox opened, leaving the inbox. */
export const dismissSignInInvitation = scenarioAction({
  name: 'dismissSignInInvitation',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.authModalClose).tap({ timeoutMs: WAIT_MS });
    await ui.get(Handles.authModalClose).expect.hidden({ timeoutMs: WAIT_MS });
    await s.session.waitForIdle();
  },
});

/** The inbox itself asks its guest to sign in, whatever is open over it. */
export async function inboxAsksToSignIn(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get('permission-denial').isVisible();
}

export const NOTIFICATIONS_HARNESS_ACTIONS = [
  openInbox,
  dismissSignInInvitation,
];
