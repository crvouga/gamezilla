import {
  actorUi,
  ensureActor,
  scenarioAction,
} from '@libs/harness-ts/actor-ui';
import { minimizeSpace, spaceBarShown } from '@libs/harness-ts/driver-gestures';
import type { ProductHarness } from '@libs/harness-ts/harness';
import {
  markSpaceQuiet,
  spaceClientIsQuiet,
} from '@libs/spaces-client-ts/space-quiet-registry';
import { SpaceQuietRoomAttr } from '@libs/spaces-shared-ts/space-quiet';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import {
  addPersonToSpace,
  openSpacePersonPicker,
} from './space-addition-actions';
import { joinSpaceFromLink, openSpaceLinkOnDevice } from './space-link';
import {
  cancelRenameSpace,
  startAllowingSpaceName,
  stopAllowingSpaceName,
} from './space-name-rule-actions';
import {
  closeSpaceShare,
  openSpaceShare,
  removePersonFromSpace,
} from './space-removal-actions';
import { returnToRetainedSpace } from './space-retained-actions';
import {
  confirmSpaceMutation,
  leaveToLobby,
  reenterOwnSpace,
  reenterSpace,
  SPACE_WAIT_MS,
  showSpacesTab,
  tapLobbyCard,
  tapSpaceAction,
  tryReenterOwnSpace,
  waitActiveSpace,
  waitForOneOf,
  waitSpaceOutcome,
} from './space-ui';
import { localSpaceHostUsername } from './spaces-ui-reads';

export const openSpacesTab = scenarioAction({
  name: 'openSpacesTab',
  act: showSpacesTab,
});

export const startSpace = scenarioAction({
  name: 'startSpace',
  act: async (s, actorId: string) => {
    await showSpacesTab(s, actorId);
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.spaceStart).tap({ timeoutMs: SPACE_WAIT_MS });
    await waitActiveSpace(s, actorId);
  },
});

export const startSpaceForOutcome = scenarioAction({
  name: 'startSpaceForOutcome',
  act: async (s, actorId: string) => {
    await showSpacesTab(s, actorId);
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.spaceStart).tap({ timeoutMs: SPACE_WAIT_MS });
    await waitForOneOf(
      s,
      actorId,
      [
        Handles.spaceClose,
        Handles.spacesNeedConnection,
        Handles.spacesHostingLimit,
      ],
      'a new space, or why not'
    );
  },
});

export const returnToLobby = scenarioAction({
  name: 'returnToLobby',
  act: leaveToLobby,
});

export const openLobbyCard = scenarioAction({
  name: 'openLobbyCard',
  act: async (s, actorId: string, hostUsername: string) => {
    await tapLobbyCard(s, actorId, hostUsername, true);
  },
});

export const joinFromPrompt = scenarioAction({
  name: 'joinFromPrompt',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    if (await spaceBarShown(ui)) {
      await waitActiveSpace(s, actorId);
      return;
    }
    await ui.get(Handles.spaceJoin).tap({ timeoutMs: SPACE_WAIT_MS });
    await waitActiveSpace(s, actorId);
  },
});

export const joinFromLobby = scenarioAction({
  name: 'joinFromLobby',
  act: async (s, actorId: string, hostUsername: string) => {
    await tapLobbyCard(s, actorId, hostUsername, false);
    await s.session.waitForIdle();
    const ui = await actorUi(s, actorId);
    const outcome = await waitSpaceOutcome(
      s,
      actorId,
      `${hostUsername}'s space or why joining is unavailable`
    );
    if (outcome !== Handles.spaceJoin) return;
    await ui.get(Handles.spaceJoin).tap({ timeoutMs: SPACE_WAIT_MS });
    await waitForOneOf(
      s,
      actorId,
      [Handles.spaceClose, Handles.spaceStopped, Handles.spacesNeedConnection],
      `joined ${hostUsername}'s space, or why not`
    );
  },
});

export const reenterActiveSpace = scenarioAction({
  name: 'reenterActiveSpace',
  act: reenterSpace,
});

export const returnToOwnSpace = scenarioAction({
  name: 'returnToOwnSpace',
  act: reenterOwnSpace,
});

export const tryReturnToOwnSpace = scenarioAction({
  name: 'tryReturnToOwnSpace',
  act: tryReenterOwnSpace,
});

const QUIET_MINUTE_MS = 60_000;
const QUIET_SLICE_MS = 60_000;

async function quietClientId(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    const id = await (await actorUi(s, actorId))
      .get(Handles.spaceQuietClient)
      .text();
    return id !== null && id.length > 0 ? id : null;
  } catch {
    return null;
  }
}

function clientAlreadyQuiet(s: ProductHarness, clientId: string): boolean {
  for (const topic of s.harness.roomNode.listTopics()) {
    const room = s.harness.roomNode.inspect(topic);
    if (room === null) continue;
    if (SpaceQuietRoomAttr.quiet.from(room.committedState)[clientId] === true)
      return true;
  }
  return false;
}

async function keepOthersAwake(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  for (const other of s.actors.keys()) {
    if (other === actorId) continue;
    const clientId = await quietClientId(s, other);
    if (
      clientId === null ||
      spaceClientIsQuiet(clientId) ||
      clientAlreadyQuiet(s, clientId)
    )
      continue;
    markSpaceQuiet(clientId, false);
  }
}

const QUIET_MAX_SLICES = 100_000;

async function advanceQuietly(
  s: ProductHarness,
  actorId: string,
  totalMs: number
): Promise<void> {
  let left = totalMs;
  for (let slice = 0; slice < QUIET_MAX_SLICES && left > 0; slice += 1) {
    const step = Math.min(QUIET_SLICE_MS, left);
    await s.session.advanceTime(step);
    left -= step;
    if (left > 0) await keepOthersAwake(s, actorId);
  }
  if (left > 0)
    throw new Error(
      `stayQuiet waits at most ${QUIET_MAX_SLICES} slices of ${QUIET_SLICE_MS}ms`
    );
}

export const stayQuiet = scenarioAction({
  name: 'stayQuiet',
  act: async (s, actorId: string, minutes: number) => {
    await ensureActor(s, actorId);
    await keepOthersAwake(s, actorId);
    await advanceQuietly(s, actorId, minutes * QUIET_MINUTE_MS);
    await s.session.waitForIdle();
  },
});

export const reopenLiveSpace = scenarioAction({
  name: 'reopenLiveSpace',
  act: async (s, actorId: string, link: string) => {
    const host = await localSpaceHostUsername(s, actorId, link);
    if (host === null) throw new Error(`${actorId} has no copy of ${link}`);
    await reenterSpace(s, actorId, host);
  },
});

export const stopSpace = scenarioAction({
  name: 'stopSpace',
  act: async (s, actorId: string) => {
    await tapSpaceAction(s, actorId, Handles.spaceStop);
    await confirmSpaceMutation(s, actorId, Handles.spaceStopConfirm);
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.spaceStopped).expect.visible({
      timeoutMs: SPACE_WAIT_MS,
    });
  },
});

export const openSpaceMembers = scenarioAction({
  name: 'openSpaceMembers',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    if (await ui.get(Handles.spaceShareClose).isVisible())
      await Promise.resolve(closeSpaceShare.act(s, actorId));
    await tapSpaceAction(s, actorId, Handles.spaceMembersButton);
    await s.session.waitForIdle();
  },
});

export const leaveSpace = scenarioAction({
  name: 'leaveSpace',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    if (await ui.get(Handles.spaceStop).isVisible()) {
      await Promise.resolve(stopSpace.act(s, actorId));
      return;
    }
    await tapSpaceAction(s, actorId, Handles.spaceLeave);
    await ui.get(Handles.spaceLeaveConfirm).tap({ timeoutMs: SPACE_WAIT_MS });
    await ui
      .get(Handles.spaceLeaveConfirm)
      .expect.hidden({ timeoutMs: SPACE_WAIT_MS });
    if (await ui.get(Handles.spaceMutationDismiss).isVisible()) {
      await ui
        .get(Handles.spaceMutationDismiss)
        .tap({ timeoutMs: SPACE_WAIT_MS });
    }
  },
});

export const renameSpace = scenarioAction({
  name: 'renameSpace',
  act: async (s, actorId: string, title: string) => {
    await tapSpaceAction(s, actorId, Handles.spaceRename);
    const ui = await actorUi(s, actorId);
    const input = ui.get(Handles.spaceRenameInput);
    await input.expect.visible({ timeoutMs: SPACE_WAIT_MS });
    await input.clear();
    await input.input(title);
    if (await ui.get(Handles.spaceRenameNotAllowed).isVisible()) return;
    await confirmSpaceMutation(s, actorId, Handles.spaceRenameConfirm);
    await ui.get(Handles.spaceMembersClose).tap({ timeoutMs: SPACE_WAIT_MS });
  },
});

export const openSpaceLink = scenarioAction({
  name: 'openSpaceLink',
  act: async (s, actorId: string, link: string) => {
    await openSpaceLinkOnDevice(s, actorId, link);
    await waitSpaceOutcome(s, actorId, `${actorId} opens the space link`);
  },
});

export const joinViaLink = scenarioAction({
  name: 'joinViaLink',
  act: async (s, actorId: string, link: string) => {
    await joinSpaceFromLink(s, actorId, link, 'observe');
  },
});

export const closeSpaceMembers = scenarioAction({
  name: 'closeSpaceMembers',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.spaceMembersClose).tap({ timeoutMs: SPACE_WAIT_MS });
    await ui
      .get(Handles.spaceMembersClose)
      .expect.hidden({ timeoutMs: SPACE_WAIT_MS });
  },
});

export const closeSpaceScreen = scenarioAction({
  name: 'closeSpaceScreen',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await minimizeSpace(ui, SPACE_WAIT_MS);
    await ui
      .get(Handles.spaceClose)
      .expect.hidden({ timeoutMs: SPACE_WAIT_MS });
  },
});

export const reopenSpaceLink = scenarioAction({
  name: 'reopenSpaceLink',
  act: async (s, actorId: string, link: string) => {
    await Promise.resolve(openSpaceLink.act(s, actorId, link));
    const ui = await actorUi(s, actorId);
    if (await ui.get(Handles.spaceJoin).isVisible()) {
      await Promise.resolve(joinFromPrompt.act(s, actorId));
    }
    await waitActiveSpace(s, actorId);
  },
});

export const SPACES_HARNESS_ACTIONS = [
  addPersonToSpace,
  openSpacePersonPicker,
  returnToRetainedSpace,
  closeSpaceShare,
  openSpaceShare,
  removePersonFromSpace,
  stopAllowingSpaceName,
  startAllowingSpaceName,
  cancelRenameSpace,
  startSpace,
  startSpaceForOutcome,
  reopenLiveSpace,
  returnToOwnSpace,
  tryReturnToOwnSpace,
  stayQuiet,
  joinViaLink,
  renameSpace,
  closeSpaceScreen,
  reopenSpaceLink,
  openSpacesTab,
  returnToLobby,
  openLobbyCard,
  joinFromPrompt,
  joinFromLobby,
  reenterActiveSpace,
  stopSpace,
  openSpaceMembers,
  closeSpaceMembers,
  leaveSpace,
  openSpaceLink,
];
