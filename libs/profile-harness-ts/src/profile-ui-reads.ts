import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { deviceMemberIdOf } from '@libs/harness-ts/identity';
import { bringToFront } from '@libs/harness-ts/observations';
import { standInName, usernameText } from '@libs/moderation-shared-ts/display';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  backToProfileTab,
  leaveUsernameEditor,
  NAV_WAIT_MS,
  openProfileEdit,
  TOAST,
} from './profile-actions';

export async function readUsernameRules(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const ui = await actorUi(s, actorId);
  const rules = ui.get('profile-username-rules');
  return (await rules.isVisible()) ? rules.text() : null;
}

export async function readSavedProfileUsername(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  await Promise.resolve(openProfileEdit.act(s, actorId));
  const ui = await actorUi(s, actorId);
  await ui.get(Handles.profileEditUsername).tap();
  const input = ui.get(Handles.profileUsernameInput);
  await input.expect.visible();
  const name = await input.text();
  await Promise.resolve(leaveUsernameEditor.act(s, actorId));
  return name;
}

export async function readUsername(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    const ui = await actorUi(s, actorId);
    const raw = await ui.get(Handles.profileDisplayUsername).text();
    if (raw === null) return null;
    return raw.startsWith('@') ? raw.slice(1) : raw;
  } catch {
    return null;
  }
}

export async function readAvatarSeed(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    const ui = await actorUi(s, actorId);
    return await ui.get(Handles.profileAvatarSeed).text();
  } catch {
    return null;
  }
}

export async function readAvatarStyleLabel(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    const ui = await actorUi(s, actorId);
    return await ui.get(Handles.profileAvatarStyle).text();
  } catch {
    return null;
  }
}

export async function avatarTraitVisible(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  try {
    const ui = await actorUi(s, actorId);
    return await ui.get(Handles.profileAvatarTrait).isVisible();
  } catch {
    return false;
  }
}

export async function readToastText(
  s: ProductHarness,
  actorId: string
): Promise<string> {
  const toast = (await actorUi(s, actorId)).get(TOAST);
  return (await toast.isVisible()) ? ((await toast.text()) ?? '') : '';
}

export async function readUsernameSaveFace(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    await bringToFront(s, actorId);
    const ui = await actorUi(s, actorId);
    const toast = ui.get(TOAST);
    if (await toast.isVisible()) {
      const told = ((await toast.text()) ?? '')
        .replace(/Try again$/, '')
        .trim();
      if (told.length > 0) return told;
    }
    const save = ui.get(Handles.profileUsernameSave);
    const face = (await save.isVisible())
      ? (await save.text())?.trim()
      : undefined;
    return (await readUsernameSharedRefusalFace(s, actorId)) ?? face ?? null;
  } catch {
    return null;
  }
}

export async function readUsernameSharedRefusalFace(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const refusal = (await actorUi(s, actorId)).get(
    Handles.profileUsernameRefusal
  );
  if (!(await refusal.isVisible())) return null;
  const text = await refusal.text();
  return (
    [
      'Username is taken',
      'That username is not allowed',
      'Username was changed recently',
    ].find((label) => text?.includes(label)) ?? null
  );
}

export async function usernameWaitingToShareShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  await bringToFront(s, actorId);
  const ui = await actorUi(s, actorId);
  if (!(await ui.get(Handles.profileDisplayUsername).isVisible()))
    await backToProfileTab(ui);
  return ui.get(Handles.profileUsernamePending).isVisible();
}

export async function readProfileTabUsername(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    const ui = await actorUi(s, actorId);
    await ui.get(Handles.tabProfile).tap({ timeoutMs: 2_000 });
    return await readUsername(s, actorId);
  } catch {
    return null;
  }
}

export async function readProfileUsernameShown(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    await bringToFront(s, actorId);
    const ui = await actorUi(s, actorId);
    if (!(await ui.get(Handles.profileDisplayUsername).isVisible()))
      await backToProfileTab(ui);
    return await readUsername(s, actorId);
  } catch {
    return null;
  }
}

export type SavedAvatar = {
  readonly seed: string | null;
  readonly styleLabel: string | null;
  readonly traitShown: boolean;
};

export async function readSavedAvatar(
  s: ProductHarness,
  actorId: string
): Promise<SavedAvatar | null> {
  try {
    const ui = await actorUi(s, actorId);
    if (!(await ui.get(Handles.profileAvatarSeed).isVisible())) {
      await backToProfileTab(ui);
      await ui.get(Handles.profileEdit).tap({ timeoutMs: NAV_WAIT_MS });
      await ui.get(Handles.profileEditAvatar).tap({ timeoutMs: NAV_WAIT_MS });
    }
    const avatar = {
      seed: await ui.get(Handles.profileAvatarSeed).text(),
      styleLabel: await ui.get(Handles.profileAvatarStyle).text(),
      traitShown: await ui.get(Handles.profileAvatarTrait).isVisible(),
    };
    await ui.get(Handles.profileAvatarCancel).tap({ timeoutMs: NAV_WAIT_MS });
    await backToProfileTab(ui);
    return avatar;
  } catch {
    return null;
  }
}

export async function profileIdOf(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return (await deviceMemberIdOf(s, actorId)) || null;
}

export async function standInNameOf(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const id = await profileIdOf(s, actorId);
  return id === null ? null : standInName(id);
}

export async function standInNoticeShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  try {
    const ui = await actorUi(s, actorId);
    await backToProfileTab(ui);
    return await ui.get(Handles.profileStandInNotice).isVisible();
  } catch {
    return false;
  }
}

export async function nameEveryoneSeesOf(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const id = await profileIdOf(s, actorId);
  if (id === null) return null;
  const rows = await s.harness.serverSql.sqlClient.query(sql<{
    readonly username: string;
  }>`
    SELECT username FROM profile WHERE id = ${id} AND deleted_at IS NULL`);
  const username = rows[0]?.username;
  if (username === undefined) return null;
  return usernameText(s.harness.teamRules.moderation.current(), username, id);
}
