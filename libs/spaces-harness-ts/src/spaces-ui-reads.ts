import { actorUi } from '@libs/harness-ts/actor-ui';
import { spaceBarShown } from '@libs/harness-ts/driver-gestures';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorLocalSql, deviceMemberIdOf } from '@libs/harness-ts/identity';
import { actorHtml, bringToFront } from '@libs/harness-ts/observations';
import { otherDevice } from '@libs/harness-ts/other-device';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { mapSqlPerTable } from '@pkgs/sql-root-shared-ts/sql-batches';

export async function openSpaceHosts(
  s: ProductHarness,
  people: readonly string[]
): Promise<Set<string>> {
  const checked = await mapSqlPerTable(people, async (person) => {
    if (!s.actors.has(person)) return null;
    const db = actorLocalSql(s, person);
    const member = await deviceMemberIdOf(s, person);
    if (db === null || member === null) return null;
    const rows = await db.query(sql<{ readonly id: string }>`
      SELECT id FROM spaces
      WHERE COALESCE(host_account_id, host_member_id) = ${member}
        AND (stopped_at IS NULL AND ended_at IS NULL) AND deleted_at IS NULL
    `);
    return rows.length > 0 ? person : null;
  });
  return new Set(checked.filter((person): person is string => person !== null));
}

async function frontUi(s: ProductHarness, actorId: string) {
  await bringToFront(s, actorId);
  return actorUi(s, actorId);
}

export async function lobbyCardVisible(
  s: ProductHarness,
  actorId: string,
  hostUsername: string
): Promise<boolean> {
  try {
    const ui = await frontUi(s, actorId);
    return await ui.get(Handles.spaceCard(hostUsername)).isVisible();
  } catch {
    return false;
  }
}

export async function lobbySpaceCardVisible(
  s: ProductHarness,
  actorId: string,
  spaceLink: string
): Promise<boolean> {
  const ui = await frontUi(s, actorId);
  return ui.get(lobbySpaceCardHandle(spaceLink)).isVisible();
}

export async function lobbySpaceCardText(
  s: ProductHarness,
  actorId: string,
  spaceLink: string
): Promise<string | null> {
  const ui = await frontUi(s, actorId);
  return ui.get(lobbySpaceCardHandle(spaceLink)).text();
}

function lobbySpaceCardHandle(spaceLink: string): string {
  const spaceId = /^\/space\/([^/?#]+)/.exec(spaceLink)?.[1];
  if (spaceId === undefined) throw new Error(`Not a space link: ${spaceLink}`);
  return Handles.spaceLobbyCard(spaceId);
}

export async function activeSpaceVisible(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  try {
    const ui = await frontUi(s, actorId);
    return await spaceBarShown(ui);
  } catch {
    return false;
  }
}

export async function spaceMemberVisible(
  s: ProductHarness,
  actorId: string,
  memberId: string
): Promise<boolean> {
  try {
    const ui = await frontUi(s, actorId);
    return await ui.get(Handles.spaceMemberRow(memberId)).isVisible();
  } catch {
    return false;
  }
}

export function spaceMemberName(
  s: ProductHarness,
  actorId: string,
  memberId: string
): Promise<string | null> {
  return textOf(s, actorId, Handles.spaceMemberName(memberId));
}

export async function spacePresenceCount(
  s: ProductHarness,
  actorId: string
): Promise<number> {
  try {
    const ui = await frontUi(s, actorId);
    const raw = (await ui.get(Handles.spacePresenceCount).text()) ?? '';
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

export async function readSpaceLink(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const actor = s.actors.get(actorId);
  if (actor === undefined) return null;
  const path = await actor.currentPath();
  return /^\/space\/[^/?#]+/.exec(path)?.[0] ?? null;
}

export async function readSpacePresenceCount(
  s: ProductHarness,
  actorId: string
): Promise<number | null> {
  try {
    const ui = await frontUi(s, actorId);
    const raw = await ui.get(Handles.spacePresenceCount).text();
    if (raw === null) return null;
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export async function spaceEndedShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  try {
    const ui = await frontUi(s, actorId);
    return await ui.get(Handles.spaceStopped).isVisible();
  } catch {
    return false;
  }
}

export async function joinOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  try {
    const ui = await frontUi(s, actorId);
    return await ui.get(Handles.spaceJoin).isVisible();
  } catch {
    return false;
  }
}

async function shows(
  s: ProductHarness,
  actorId: string,
  handle: string
): Promise<boolean> {
  try {
    const ui = await frontUi(s, actorId);
    return await ui.get(handle).isVisible();
  } catch {
    return false;
  }
}

async function textOf(
  s: ProductHarness,
  actorId: string,
  handle: string
): Promise<string | null> {
  try {
    const ui = await frontUi(s, actorId);
    if (!(await ui.get(handle).isVisible())) return null;
    return await ui.get(handle).text();
  } catch {
    return null;
  }
}

export async function returnToSpaceOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  await bringToFront(s, actorId);
  const html = await actorHtml(s, actorId);
  if (html === null) return false;
  return (
    html.includes('data-testid="space-card-') ||
    html.includes('data-testid="space-miniplayer-open-')
  );
}

export async function otherDeviceInSameSpace(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const here = await readSpaceLink(s, actorId);
  const there = await readSpaceLink(s, otherDevice(actorId));
  return here !== null && here === there;
}

export async function hostingLimitShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  if (await shows(s, actorId, Handles.spacesHostingLimit)) return true;
  const phone = otherDevice(actorId);
  if (!s.actors.has(phone)) return false;
  return shows(s, phone, Handles.spacesHostingLimit);
}

export function spacesNeedConnectionShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return shows(s, actorId, Handles.spacesNeedConnection);
}

export function spaceHostOfflineShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return shows(s, actorId, Handles.spaceHostOffline);
}

export function leaveOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return shows(s, actorId, Handles.spaceLeave);
}

export async function joinRetryOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const join = ui.get(Handles.spaceJoin);
  return (
    (await join.isVisible()) && (await join.attribute('disabled')) === null
  );
}

export async function hostedSpaceCount(
  s: ProductHarness,
  actorId: string
): Promise<number> {
  const raw = await textOf(s, actorId, Handles.spacesHostingCount);
  const n = Number.parseInt(/\d+/.exec(raw ?? '')?.[0] ?? '0', 10);
  return Number.isFinite(n) ? n : 0;
}

export function spaceNotFoundShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return shows(s, actorId, Handles.spaceNotFound);
}

export async function backToSpacesOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return (
    (await shows(s, actorId, Handles.spaceNotFoundBack)) ||
    (await shows(s, actorId, Handles.spaceUnreachableBack)) ||
    ((await shows(s, actorId, Handles.spaceJoinPrompt)) &&
      (await shows(s, actorId, Handles.navBack)))
  );
}

export function spaceUnreachableShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return shows(s, actorId, Handles.spaceUnreachable);
}

export function spaceRetryOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return shows(s, actorId, Handles.spaceUnreachableRetry);
}

export function spaceNameShown(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return textOf(s, actorId, Handles.spaceName);
}

export function lobbyCardText(
  s: ProductHarness,
  actorId: string,
  hostUsername: string
): Promise<string | null> {
  return textOf(s, actorId, Handles.spaceCard(hostUsername));
}

export function spaceNameRefusalShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return shows(s, actorId, Handles.spaceRenameNotAllowed);
}

export async function renameOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await frontUi(s, actorId);
  const settings = ui.get(Handles.spaceSettings);
  if (!(await settings.isVisible())) return false;
  await settings.tap();
  const close = ui.get(Handles.spaceMembersClose);
  await close.expect.visible();
  const offered = await ui.get(Handles.spaceRename).isVisible();
  await close.tap();
  return offered;
}

export async function localSpaceHostUsername(
  s: ProductHarness,
  actorId: string,
  link: string
): Promise<string | null> {
  const local = actorLocalSql(s, actorId);
  const spaceId = /^\/space\/([^/?#]+)/.exec(link)?.[1];
  if (local === null || spaceId === undefined) return null;
  const rows = await local.query(sql<{ readonly username: string | null }>`
    SELECT p.username
    FROM spaces AS s
    INNER JOIN profile AS p
      ON p.id = COALESCE(s.host_account_id, s.host_member_id)
    WHERE s.id = ${spaceId}
    LIMIT 1`);
  return rows[0]?.username ?? null;
}
