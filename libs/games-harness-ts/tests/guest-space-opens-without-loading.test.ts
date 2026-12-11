import { expect, test } from 'bun:test';
import { actorPage } from '@libs/harness-ts/actor-page';
import { actorUi } from '@libs/harness-ts/actor-ui';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { focusActor } from '@libs/harness-ts/shell-actions';
import {
  closeSpaceScreen,
  joinViaLink,
  openSpaceMembers,
  openSpacesTab,
  startSpace,
} from '@libs/spaces-harness-ts/space-actions';
import {
  readSpaceLink,
  readSpacePresenceCount,
} from '@libs/spaces-harness-ts/spaces-ui-reads';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { openConformanceHarness } from './conformance-world';

function countLoadingStages(page: HTMLElement) {
  const selector = `[data-testid="${Handles.spaceLoading}"]`;
  const seen = { count: 0 };
  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      for (const node of change.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(selector) || node.querySelector(selector) !== null)
          seen.count += 1;
      }
    }
  });
  observer.observe(page, { subtree: true, childList: true });
  return { seen, [Symbol.dispose]: () => observer.disconnect() };
}

async function presenceCount(
  s: Awaited<ReturnType<typeof openConformanceHarness>>,
  actor: string,
  count: number
): Promise<void> {
  await s.until((world) => readSpacePresenceCount(world, actor), {
    pred: (actual) => actual === count,
    maxMs: 20_000,
  });
}

test('a guest back in the lobby is away, and reopens the space without a loading stage', async () => {
  await using s = await openConformanceHarness();
  const host = 'alice';
  const guest = 'bob';
  await s.apply(signInWithGoogle, host);
  await s.apply(startSpace, host);
  const link = await s.read(readSpaceLink, host);
  if (!link) throw new Error('missing space link');
  await s.apply(signInWithGoogle, guest);
  await s.apply(joinViaLink, guest, link);
  await s.apply(focusActor, host);
  await s.apply(openSpaceMembers, host);
  await presenceCount(s, host, 2);
  await s.apply(focusActor, guest);

  await s.apply(closeSpaceScreen, guest);
  await s.apply(focusActor, host);
  await presenceCount(s, host, 1);

  await s.apply(focusActor, guest);
  await s.apply(openSpacesTab, guest);
  await s.advanceTime(2_000);
  using loading = countLoadingStages(await s.read(actorPage, guest));
  const ui = await s.read(actorUi, guest);
  await ui.get(Handles.spaceLobbyCard(link.slice('/space/'.length))).tap();
  await ui.get(Handles.spaceActive).expect.visible();
  expect(loading.seen.count).toBe(0);

  await s.apply(focusActor, host);
  await presenceCount(s, host, 2);
}, 120_000);
