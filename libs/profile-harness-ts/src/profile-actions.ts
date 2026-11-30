import { actorUi, pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import {
  expectShellShown,
  minimizeSpace,
  spaceBarShown,
} from '@libs/harness-ts/driver-gestures';
import type { StyleKey } from '@libs/profile-shared-ts/dicebear-styles';
import {
  STYLE_KEYS,
  styleLabel,
} from '@libs/profile-shared-ts/dicebear-styles';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { openProfileAddress, pressProfileControl } from './profile-direct-open';
import {
  startAllowingUsername,
  stopAllowingUsername,
} from './team-rule-actions';

type ActorUi = Awaited<ReturnType<typeof actorUi>>;

export const NAV_WAIT_MS = 2_000;
const MAX_BACK_STEPS = 4;

export async function backToProfileTab(ui: ActorUi): Promise<void> {
  await expectShellShown(ui);
  for (let step = 0; step < MAX_BACK_STEPS; step += 1) {
    if (await ui.get(Handles.profileEdit).isVisible()) return;
    if (await ui.get(Handles.profileUsernameCancel).isVisible()) {
      await ui
        .get(Handles.profileUsernameCancel)
        .tap({ timeoutMs: NAV_WAIT_MS });
    } else if (await ui.get(Handles.tabProfile).isVisible()) {
      await ui.get(Handles.tabProfile).tap({ timeoutMs: NAV_WAIT_MS });
    } else if (await spaceBarShown(ui)) {
      await minimizeSpace(ui, NAV_WAIT_MS);
    } else if (await ui.get(Handles.navBack).isVisible()) {
      await ui.get(Handles.navBack).tap({ timeoutMs: NAV_WAIT_MS });
    } else {
      await ui.get(Handles.tabProfile).tap();
    }
  }
  await ui.get(Handles.profileEdit).expect.visible();
}

export const openProfileEdit = scenarioAction({
  name: 'openProfileEdit',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    if (!(await ui.get(Handles.profileEditUsername).isVisible())) {
      await backToProfileTab(ui);
      await ui.get(Handles.profileEdit).tap();
    }
    await ui.get(Handles.profileEditUsername).expect.visible();
    await ui.get(Handles.profileEditAvatar).expect.visible();
  },
});

export const setUsername = scenarioAction({
  name: 'setUsername',
  act: async (s, actorId: string, username: string) => {
    const ui = await actorUi(s, actorId);
    await s.session.waitForIdle();
    await ui.get(Handles.profileEditUsername).tap();
    const input = ui.get(Handles.profileUsernameInput);
    await input.expect.visible();
    await input.clear();
    await input.input(username);
    await ui.get(Handles.profileUsernameSave).tap();
    await ui.get(Handles.profileUsernameSave).expect.text('Saved');
    await ui.get(Handles.profileUsernameCancel).tap();
    await ui.get(Handles.profileEditUsername).expect.visible();
    await ui.get(Handles.navBack).tap();
    await ui.get(Handles.profileEdit).expect.visible();
  },
});

export const openAvatarEditor = scenarioAction({
  name: 'openAvatarEditor',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.profileEditAvatar).tap();
    await ui.get(Handles.profileAvatarSeed).expect.visible();
    await ui.get(Handles.profileAvatarStyle).expect.visible();
  },
});

export const setAvatarSeed = scenarioAction({
  name: 'setAvatarSeed',
  act: async (s, actorId: string, seed: string) => {
    const ui = await actorUi(s, actorId);
    const input = ui.get(Handles.profileAvatarSeed);
    await input.expect.visible();
    await input.clear();
    await input.input(seed);
  },
});

function styleKeyForLabel(label: string): StyleKey {
  const key = STYLE_KEYS.find((candidate) => styleLabel(candidate) === label);
  if (key === undefined)
    throw new Error(`no avatar style is labelled "${label}"`);
  return key;
}

export const setAvatarStyle = scenarioAction({
  name: 'setAvatarStyle',
  act: async (s, actorId: string, label: string) => {
    const ui = await actorUi(s, actorId);
    await s.session.waitForIdle();
    await ui.get(Handles.profileAvatarStyle).tap();
    await ui.get(Handles.profileAvatarStyleSearch).input(label);
    await ui
      .get(Handles.profileAvatarStyleOption(styleKeyForLabel(label)))
      .tap();
    await ui.get(Handles.profileAvatarStyle).expect.visible();
  },
});

export const saveAvatar = scenarioAction({
  name: 'saveAvatar',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.profileAvatarSave).tap();
    await ui.get(Handles.profileAvatarSave).expect.text('Saved');
  },
});

export const openProfileAvatarShortcut = scenarioAction({
  name: 'openProfileAvatarShortcut',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await backToProfileTab(ui);
    await ui.get('profile-change-avatar').tap();
    await ui.get(Handles.profileAvatarSeed).expect.visible();
  },
});

export const leaveAvatarEditor = scenarioAction({
  name: 'leaveAvatarEditor',
  act: async (
    s,
    actorId: string,
    from: 'profile' | 'editor menu' = 'editor menu'
  ) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.profileAvatarCancel).tap();
    await ui
      .get(from === 'profile' ? Handles.profileEdit : Handles.profileEditAvatar)
      .expect.visible();
  },
});

export const cancelAvatarEdits = scenarioAction({
  name: 'cancelAvatarEdits',
  act: async (s, actorId: string, discard: boolean) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.profileAvatarCancel).tap();
    if (!discard) {
      await ui.get(Handles.profileAvatarDiscardKeep).tap();
      await ui.get(Handles.profileAvatarDiscardKeep).expect.hidden();
      await ui.get(Handles.profileAvatarSeed).expect.visible();
      return;
    }
    await ui.get(Handles.profileAvatarDiscardConfirm).tap();
    await ui.get(Handles.profileEditAvatar).expect.visible();
  },
});

const SAVE_WAIT_MS = 10_000;
const UNSETTLED_SAVE_FACES = ['Save', 'Saving…'];

export const submitUsername = scenarioAction({
  name: 'submitUsername',
  act: async (s, actorId: string, username: string) => {
    const ui = await actorUi(s, actorId);
    await s.session.waitForIdle();
    if (!(await ui.get(Handles.profileUsernameInput).isVisible())) {
      await ui.get(Handles.profileEditUsername).tap();
    }
    const input = ui.get(Handles.profileUsernameInput);
    await input.expect.visible();
    await input.clear();
    await input.input(username);
    await ui.get(Handles.profileUsernameSave).tap();
    await pollUntil(
      s,
      async () => {
        const face = (await ui.get(Handles.profileUsernameSave).text()) ?? '';
        return UNSETTLED_SAVE_FACES.includes(face.trim()) ? null : face;
      },
      { maxMs: SAVE_WAIT_MS, description: 'username save settled' }
    );
  },
});

export const typeUsernameDraft = scenarioAction({
  name: 'typeUsernameDraft',
  act: async (s, actorId: string, username: string) => {
    const ui = await actorUi(s, actorId);
    await s.session.waitForIdle();
    await ui.get(Handles.profileEditUsername).tap();
    const input = ui.get(Handles.profileUsernameInput);
    await input.expect.visible();
    await input.clear();
    await input.input(username);
  },
});

export const openUsernameEditor = scenarioAction({
  name: 'openUsernameEditor',
  act: async (s, actorId: string) => {
    await Promise.resolve(openProfileEdit.act(s, actorId));
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.profileEditUsername).tap();
    await ui.get(Handles.profileUsernameInput).expect.visible();
  },
});

export const leaveUsernameEditor = scenarioAction({
  name: 'leaveUsernameEditor',
  act: async (s, actorId: string) => {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.profileUsernameCancel).tap();
    await ui.get(Handles.profileEditUsername).expect.visible();
    await ui.get(Handles.navBack).tap();
    await ui.get(Handles.profileEdit).expect.visible();
  },
});

export const PROFILE_HARNESS_ACTIONS = [
  openProfileEdit,
  setUsername,
  submitUsername,
  typeUsernameDraft,
  openUsernameEditor,
  cancelAvatarEdits,
  leaveUsernameEditor,
  openAvatarEditor,
  setAvatarSeed,
  setAvatarStyle,
  saveAvatar,
  leaveAvatarEditor,
  openProfileAvatarShortcut,
  openProfileAddress,
  pressProfileControl,
  stopAllowingUsername,
  startAllowingUsername,
];
