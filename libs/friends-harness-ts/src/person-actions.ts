import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorUsername } from '@libs/harness-ts/run-scope';
import { backToTabs } from '@libs/harness-ts/shell-actions';
import { searchUsername } from '@libs/search-harness-ts/search-actions';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { USER_SEARCH_DEBOUNCE_MS } from '@libs/user-search-shared-ts/user-search-types';
import { showKnownPerson } from './known-person-view';

const WAIT_MS = 10_000;
const HIDDEN_MS = 5_000;
const OVERFLOW_MENU = 'header-overflow-menu';

type Surface = ProductHarness;

async function expectPersonScreen(
  s: Surface,
  actorId: string,
  username: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  await ui
    .get(Handles.friendUserUsername)
    .expect.text(`@${actorUsername(s, username)}`, { timeoutMs: WAIT_MS });
}

export const openPersonFromSearch = scenarioAction({
  name: 'openPersonFromSearch',
  act: async (s, actorId: string, username: string) => {
    await Promise.resolve(backToTabs.act(s, actorId));
    await Promise.resolve(searchUsername.act(s, actorId, username));
    const ui = await actorUi(s, actorId);
    const row = Handles.searchUserResultOpen(actorUsername(s, username));
    await pollUntil(
      s,
      async () => ((await ui.get(row).isVisible()) ? true : null),
      {
        maxMs: WAIT_MS,
        stepMs: USER_SEARCH_DEBOUNCE_MS,
        description: `open ${username} from search`,
      }
    );
    await ui.get(row).tap({ timeoutMs: WAIT_MS });
    await expectPersonScreen(s, actorId, username);
  },
});

export const viewProfileFromRequest = scenarioAction({
  name: 'viewProfileFromRequest',
  act: async (s, actorId: string, fromUsername: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.tabNotifications).tap({ timeoutMs: WAIT_MS });
    const card = Handles.notificationsFriendRequestCard(
      actorUsername(s, fromUsername)
    );
    await ui.get(card).tap({ timeoutMs: WAIT_MS });
    await ui
      .get(
        Handles.notificationsFriendRequestViewProfile(
          actorUsername(s, fromUsername)
        )
      )
      .tap({ timeoutMs: WAIT_MS });
    await expectPersonScreen(s, actorId, fromUsername);
  },
});

export const openAcceptedNotification = scenarioAction({
  name: 'openAcceptedNotification',
  act: async (s, actorId: string, username: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.tabNotifications).tap({ timeoutMs: WAIT_MS });
    const card = Handles.notificationsFriendAcceptedCard(
      actorUsername(s, username)
    );
    await ui.get(card).tap({ timeoutMs: WAIT_MS });
    await expectPersonScreen(s, actorId, username);
  },
});

async function tapPill(
  s: Surface,
  actorId: string,
  pill: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  await ui.get(pill).tap({ timeoutMs: WAIT_MS });
  await s.session.waitForIdle();
}

export const sendRequestFromProfile = scenarioAction({
  name: 'sendRequestFromProfile',
  act: async (s, actorId: string, username: string) => {
    const ui = await actorUi(s, actorId);
    const onProfile =
      (await ui.get(Handles.friendUserUsername).isVisible()) &&
      (await ui.get(Handles.friendUserUsername).text()) ===
        `@${actorUsername(s, username)}`;
    if (!onProfile) {
      if (!(await showKnownPerson(s, actorId, username)))
        await Promise.resolve(openPersonFromSearch.act(s, actorId, username));
    }
    await tapPill(s, actorId, Handles.friendAdd(actorUsername(s, username)));
  },
});

export const openKnownPersonProfile = scenarioAction({
  name: 'openKnownPersonProfile',
  act: async (s, actorId: string, username: string) => {
    if (!(await showKnownPerson(s, actorId, username)))
      throw new Error(`${actorId} has no known profile for ${username}`);
    await expectPersonScreen(s, actorId, username);
  },
});

export const confirmFromProfile = scenarioAction({
  name: 'confirmFromProfile',
  act: async (s, actorId: string, fromUsername: string) => {
    await tapPill(
      s,
      actorId,
      Handles.friendConfirm(actorUsername(s, fromUsername))
    );
  },
});

export const declineFromProfile = scenarioAction({
  name: 'declineFromProfile',
  act: async (s, actorId: string, fromUsername: string) => {
    await tapPill(
      s,
      actorId,
      Handles.friendDecline(actorUsername(s, fromUsername))
    );
  },
});

export const askAgainFromSearch = scenarioAction({
  name: 'askAgainFromSearch',
  act: async (s, actorId: string, username: string) => {
    await Promise.resolve(searchUsername.act(s, actorId, username));
    await tapPill(s, actorId, Handles.friendAdd(actorUsername(s, username)));
  },
});

export const followSearchSignIn = scenarioAction({
  name: 'followSearchSignIn',
  act: async (s, actorId: string) => {
    await tapPill(s, actorId, `${Handles.searchDenied}-action`);
  },
});

export const followFindFriends = scenarioAction({
  name: 'followFindFriends',
  act: async (s, actorId: string) => {
    await tapPill(s, actorId, `${Handles.friendsEmpty}-action`);
  },
});

export const blockPerson = scenarioAction({
  name: 'blockPerson',
  act: async (s, actorId: string, username: string) => {
    await expectPersonScreen(s, actorId, username);
    const ui = await actorUi(s, actorId);
    if (await ui.get(OVERFLOW_MENU).isVisible()) {
      await ui.get(OVERFLOW_MENU).tap({ timeoutMs: WAIT_MS });
    }
    await ui
      .get(Handles.friendBlock(actorUsername(s, username)))
      .tap({ timeoutMs: WAIT_MS });
    const confirm = Handles.friendBlockConfirm(actorUsername(s, username));
    await ui.get(confirm).tap({ timeoutMs: WAIT_MS });
    await ui
      .get(Handles.friendBlockSuccess(actorUsername(s, username)))
      .expect.visible({ timeoutMs: WAIT_MS });
    await ui
      .get(Handles.friendBlockDone(actorUsername(s, username)))
      .tap({ timeoutMs: WAIT_MS });
    await ui
      .get(Handles.friendBlockSuccess(actorUsername(s, username)))
      .expect.hidden({ timeoutMs: HIDDEN_MS });
    await Promise.resolve(backToTabs.act(s, actorId));
    await ui.get(Handles.tabProfile).expect.visible({ timeoutMs: WAIT_MS });
  },
});

export const keepFriend = scenarioAction({
  name: 'keepFriend',
  act: async (s, actorId: string, username: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(OVERFLOW_MENU).tap({ timeoutMs: WAIT_MS });
    await ui
      .get(Handles.friendRemove(actorUsername(s, username)))
      .tap({ timeoutMs: WAIT_MS });
    const cancel = Handles.friendRemoveCancel(actorUsername(s, username));
    await ui.get(cancel).tap({ timeoutMs: WAIT_MS });
    await ui.get(cancel).expect.hidden({ timeoutMs: HIDDEN_MS });
  },
});

export const PERSON_HARNESS_ACTIONS = [
  openPersonFromSearch,
  openKnownPersonProfile,
  viewProfileFromRequest,
  openAcceptedNotification,
  sendRequestFromProfile,
  confirmFromProfile,
  declineFromProfile,
  askAgainFromSearch,
  followSearchSignIn,
  followFindFriends,
  blockPerson,
  keepFriend,
];
