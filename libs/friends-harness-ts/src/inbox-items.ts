import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { visible } from '@libs/harness-ts/observations';
import { actorUsername } from '@libs/harness-ts/run-scope';
import { focusActor } from '@libs/harness-ts/shell-actions';
import { openInbox } from '@libs/notifications-harness-ts/notifications-actions';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const WAIT_MS = 15_000;

const LIST_HANDLE = {
  ordinary: Handles.notificationsFilterAll,
  waiting: Handles.notificationsFilterWaiting,
  archived: Handles.notificationsFilterArchived,
} as const;

export type InboxList = keyof typeof LIST_HANDLE;

async function onInbox(s: ProductHarness, actorId: string): Promise<void> {
  await Promise.resolve(focusActor.act(s, actorId));
  const ui = await actorUi(s, actorId);
  if (await ui.get(Handles.notificationsFilterAll).isVisible()) return;
  await Promise.resolve(openInbox.act(s, actorId));
}

export const openInboxItem = scenarioAction({
  name: 'openInboxItem',
  act: async (s, actorId: string, fromUsername: string) => {
    await onInbox(s, actorId);
    const ui = await actorUi(s, actorId);
    await ui
      .get(
        Handles.notificationsFriendRequestCard(actorUsername(s, fromUsername))
      )
      .tap({ timeoutMs: WAIT_MS });
    await s.session.waitForIdle();
  },
});

export const markInboxRead = scenarioAction({
  name: 'markInboxRead',
  act: async (s, actorId: string) => {
    await onInbox(s, actorId);
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.notificationsMarkAllRead).tap({ timeoutMs: WAIT_MS });
    await s.session.waitForIdle();
  },
});

export const archiveInboxItem = scenarioAction({
  name: 'archiveInboxItem',
  act: async (s, actorId: string, fromUsername: string) => {
    await onInbox(s, actorId);
    const ui = await actorUi(s, actorId);
    const card = Handles.notificationsFriendRequestCard(
      actorUsername(s, fromUsername)
    );
    await ui
      .get(Handles.notificationsCardMenu(card))
      .tap({ timeoutMs: WAIT_MS });
    await ui
      .get(Handles.notificationsArchive(card))
      .tap({ timeoutMs: WAIT_MS });
    await s.session.waitForIdle();
  },
});

export const chooseInboxList = scenarioAction({
  name: 'chooseInboxList',
  act: async (s, actorId: string, list: InboxList) => {
    await onInbox(s, actorId);
    const ui = await actorUi(s, actorId);
    await ui.get(LIST_HANDLE[list]).tap({ timeoutMs: WAIT_MS });
    await s.session.waitForIdle();
  },
});

export async function inboxItemState(
  s: ProductHarness,
  actorId: string,
  fromUsername: string
): Promise<string | null> {
  const ui = await actorUi(s, actorId);
  const card = ui.get(
    Handles.notificationsFriendRequestCard(actorUsername(s, fromUsername))
  );
  if (!(await card.isVisible())) return null;
  return card.attribute('data-inbox-state');
}

export async function connectionMissingShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return visible(s, actorId, [Handles.notificationsConnectionMissing]);
}
