import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorUsername } from '@libs/harness-ts/run-scope';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const WAIT_MS = 10_000;

export async function searchResultVisible(
  s: ProductHarness,
  actorId: string,
  username: string
): Promise<boolean> {
  try {
    const ui = await actorUi(s, actorId);
    await ui
      .get(Handles.searchUserResult(actorUsername(s, username)))
      .expect.visible({ timeoutMs: WAIT_MS });
    return true;
  } catch {
    return false;
  }
}

async function focused(s: ProductHarness, actorId: string) {
  const ui = await actorUi(s, actorId);
  await ui.get('harness-focus-probe').expect.hidden({ timeoutMs: 1 });
  return ui;
}

async function shown(
  s: ProductHarness,
  actorId: string,
  handle: string
): Promise<boolean> {
  try {
    return await (await focused(s, actorId)).get(handle).isVisible();
  } catch {
    return false;
  }
}

export async function searchShowsNobody(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return await shown(s, actorId, Handles.searchEmpty);
}

export async function searchNeedsAccount(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return await shown(s, actorId, Handles.searchDenied);
}

export async function peopleSearchOpen(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return await shown(s, actorId, Handles.searchInput);
}

export async function searchNeedsConnection(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  return await shown(s, actorId, Handles.searchNeedsConnection);
}
