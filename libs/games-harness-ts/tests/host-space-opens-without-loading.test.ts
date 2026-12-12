import { expect, test } from 'bun:test';
import { CHESS_HARNESS_GAME } from '@libs/chess-root-harness-ts/chess-harness-game';
import { actorPage } from '@libs/harness-ts/actor-page';
import { actorUi } from '@libs/harness-ts/actor-ui';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { visible } from '@libs/harness-ts/observations';
import {
  closeSpaceScreen,
  startSpace,
} from '@libs/spaces-harness-ts/space-actions';
import { readSpaceLink } from '@libs/spaces-harness-ts/spaces-ui-reads';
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

// regression: space-started-here-shows-role-loading
test('a host starts, closes and reopens their space without a loading stage', async () => {
  await using s = await openConformanceHarness();
  const host = 'alice';
  const picker = Handles.gameMenu(CHESS_HARNESS_GAME.shared.id);
  await s.apply(signInWithGoogle, host);
  using loading = countLoadingStages(await s.read(actorPage, host));

  await s.apply(startSpace, host);
  expect(await s.read(visible, host, [picker])).toBe(true);
  expect(loading.seen.count).toBe(0);

  const link = await s.read(readSpaceLink, host);
  if (!link) throw new Error('missing space link');
  await s.apply(closeSpaceScreen, host);
  expect(loading.seen.count).toBe(0);

  const ui = await s.read(actorUi, host);
  await ui.get(Handles.spaceLobbyCard(link.slice('/space/'.length))).tap();
  await ui.get(picker).expect.visible();
  expect(loading.seen.count).toBe(0);
}, 120_000);
