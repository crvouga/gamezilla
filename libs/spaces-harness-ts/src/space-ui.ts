import { actorUi, pollUntil } from '@libs/harness-ts/actor-ui';
import {
  expectShellShown,
  minimizeSpace,
  spaceBarShown,
} from '@libs/harness-ts/driver-gestures';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorHtml } from '@libs/harness-ts/observations';
import { backToTabs } from '@libs/harness-ts/shell-actions';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { tapSpaceBarControl } from './space-bar-gestures';

export const SPACE_WAIT_MS = 10_000;
export const SPACE_HIDDEN_MS = 5_000;

export async function showSpacesTab(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  await expectShellShown(ui, SPACE_WAIT_MS);
  const hostingDismiss = `${Handles.spacesHostingLimit}-dismiss`;
  if (await ui.get(hostingDismiss).isVisible()) {
    await ui.get(hostingDismiss).tap({ timeoutMs: SPACE_WAIT_MS });
    await s.session.waitForIdle();
  }
  if (await spaceBarShown(ui)) {
    await minimizeSpace(ui, SPACE_WAIT_MS);
    await s.session.waitForIdle();
  }
  if (await ui.get(Handles.spaceStoppedBack).isVisible()) {
    // A stopped space shows the space's own top bar, not the tab bar.
    await ui.get(Handles.spaceStoppedBack).tap({ timeoutMs: SPACE_WAIT_MS });
    await s.session.waitForIdle();
  }
  if (!(await ui.get(Handles.tabSpaces).isVisible())) {
    await Promise.resolve(backToTabs.act(s, actorId));
  }
  await ui.get(Handles.tabSpaces).tap({ timeoutMs: SPACE_WAIT_MS });
  await ui.get(Handles.spaceStart).expect.visible({ timeoutMs: SPACE_WAIT_MS });
}

export async function waitActiveSpace(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  await waitForOneOf(
    s,
    actorId,
    [Handles.spaceClose],
    `${actorId} inside the space`
  );
}

type Visibility = {
  readonly get: (handle: string) => {
    readonly isVisible: () => Promise<boolean>;
  };
};

async function outcomeShown(ui: Visibility, handle: string): Promise<boolean> {
  if (handle !== Handles.spaceClose) return ui.get(handle).isVisible();
  return (
    (await ui.get(Handles.spaceActive).isVisible()) &&
    !(await ui.get(Handles.spaceLoading).isVisible())
  );
}

export async function returnedToSpace(ui: Visibility): Promise<boolean> {
  return (
    (await outcomeShown(ui, Handles.spaceClose)) ||
    (await outcomeShown(ui, Handles.spaceUnreachable))
  );
}

export async function waitReturnedToSpace(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  await pollUntil(s, async () => ((await returnedToSpace(ui)) ? true : null), {
    maxMs: SPACE_WAIT_MS,
    description: `${actorId} back in the space or told it can't be reached`,
  });
}

export async function waitForLobbyCard(
  s: ProductHarness,
  actorId: string,
  hostUsername: string
): Promise<string> {
  const handle = Handles.spaceCard(hostUsername);
  const ui = await actorUi(s, actorId);
  let opened = false;
  return pollUntil(
    s,
    async () => {
      if (!opened) {
        await showSpacesTab(s, actorId);
        opened = true;
      }
      if (await ui.get(handle).isVisible()) return handle;
      opened = false;
      return null;
    },
    { maxMs: SPACE_WAIT_MS, description: `lobby card ${handle}` }
  );
}

export async function tapLobbyCard(
  s: ProductHarness,
  actorId: string,
  hostUsername: string,
  expectJoinPrompt: boolean
): Promise<void> {
  const handle = await waitForLobbyCard(s, actorId, hostUsername);
  const ui = await actorUi(s, actorId);
  await ui.get(handle).tap({ timeoutMs: SPACE_WAIT_MS });
  if (expectJoinPrompt) {
    await ui.get(Handles.spaceJoin).expect.visible({
      timeoutMs: SPACE_WAIT_MS,
    });
  }
}

export async function leaveToLobby(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  await showSpacesTab(s, actorId);
}

const OWN_SPACE_WAIT_MS = 15_000;
const OWN_SPACE_POLL_MS = 250;

export async function ownSpaceCard(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  await showSpacesTab(s, actorId);
  const html = await actorHtml(s, actorId);
  const cards = [
    ...(html ?? '').matchAll(/data-testid="(space-card-[^"]+)"/g),
  ].map((match) => match[1] ?? '');
  if (cards.length === 1) return cards[0] ?? null;
  const saved = [
    ...(html ?? '').matchAll(/data-testid="(space-miniplayer-open-[^"]+)"/g),
  ].map((match) => match[1] ?? '');
  return saved.length === 1 ? (saved[0] ?? null) : null;
}

export async function liveSpacePillShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const html = await actorHtml(s, actorId);
  return /data-testid="space-miniplayer(?:-open-[^"]+)?"/.test(html ?? '');
}

export async function reenterOwnSpace(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  await expectShellShown(ui, OWN_SPACE_WAIT_MS);
  if (!(await spaceBarShown(ui))) {
    const card = await pollUntil(s, () => ownSpaceCard(s, actorId), {
      maxMs: OWN_SPACE_WAIT_MS,
      stepMs: OWN_SPACE_POLL_MS,
      description: `${actorId}'s own space card`,
    });
    await ui.get(card).tap({ timeoutMs: OWN_SPACE_WAIT_MS });
  }
  await waitReturnedToSpace(s, actorId);
}

const TRY_RETURN_MS = 2_000;

export async function tryReenterOwnSpace(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  if (await spaceBarShown(ui)) return;
  const card = await pollUntil(s, () => ownSpaceCard(s, actorId), {
    maxMs: TRY_RETURN_MS,
    stepMs: OWN_SPACE_POLL_MS,
    description: `${actorId}'s own space card`,
  }).catch(() => null);
  if (card === null) return;
  await ui.get(card).tap({ timeoutMs: SPACE_WAIT_MS });
  await waitReturnedToSpace(s, actorId);
}

export async function reenterSpace(
  s: ProductHarness,
  actorId: string,
  hostUsername: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  await expectShellShown(ui, SPACE_WAIT_MS);
  if (await spaceBarShown(ui)) {
    await waitActiveSpace(s, actorId);
    return;
  }
  await showSpacesTab(s, actorId);
  await tapLobbyCard(s, actorId, hostUsername, false);
  await waitActiveSpace(s, actorId);
}

export async function confirmSpaceMutation(
  s: ProductHarness,
  actorId: string,
  submitHandle: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  await ui.get(submitHandle).tap({ timeoutMs: SPACE_WAIT_MS });
  await ui.get(submitHandle).expect.hidden({ timeoutMs: SPACE_HIDDEN_MS });
  await ui.get(Handles.spaceMutationDismiss).tap({ timeoutMs: SPACE_WAIT_MS });
  await ui.get(Handles.spaceMutationDismiss).expect.hidden({
    timeoutMs: SPACE_HIDDEN_MS,
  });
}

export const SPACE_LINK_RECOVERY = [
  Handles.spaceStopped,
  Handles.spaceJoinUnavailable,
  Handles.spaceNotFound,
  Handles.spaceHostOffline,
  Handles.spacesNeedConnection,
  Handles.spaceUnreachable,
] as const;

const SPACE_OUTCOMES = [
  Handles.spaceJoin,
  Handles.spaceClose,
  ...SPACE_LINK_RECOVERY,
  Handles.spacesHostingLimit,
] as const;

export async function waitForOneOf(
  s: ProductHarness,
  actorId: string,
  handles: readonly string[],
  description: string
): Promise<string> {
  const ui = await actorUi(s, actorId);
  return pollUntil(
    s,
    async () => {
      for (const handle of handles) {
        if (await outcomeShown(ui, handle)) return handle;
      }
      return null;
    },
    { maxMs: SPACE_WAIT_MS, description, actor: actorId }
  );
}

export function waitSpaceOutcome(
  s: ProductHarness,
  actorId: string,
  description: string
): Promise<string> {
  return waitForOneOf(s, actorId, SPACE_OUTCOMES, description);
}

export async function expectJoinPrompt(
  s: ProductHarness,
  actorId: string,
  link: string
): Promise<void> {
  const outcome = await waitSpaceOutcome(s, actorId, `space link ${link}`);
  if (outcome === Handles.spaceJoin || outcome === Handles.spaceClose) return;
  throw new Error(
    `${actorId} opened ${link} and saw ${outcome} instead of the join prompt`
  );
}

export async function tapSpaceAction(
  s: ProductHarness,
  actorId: string,
  handle: string
): Promise<void> {
  const ui = await actorUi(s, actorId);
  if (handle === Handles.spaceRename && !(await ui.get(handle).isVisible())) {
    await tapSpaceBarControl(ui, Handles.spaceSettings, SPACE_WAIT_MS);
  }
  await tapSpaceBarControl(ui, handle, SPACE_WAIT_MS);
}
