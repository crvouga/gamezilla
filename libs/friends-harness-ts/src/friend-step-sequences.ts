import type { ProductHarness } from '@libs/harness-ts/harness';
import { accountIdOf } from '@libs/harness-ts/identity';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { backToTabs, focusActor } from '@libs/harness-ts/shell-actions';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { rememberedUsername } from '@libs/profile-harness-ts/remembered-username';
import { closeSpaceScreen } from '@libs/spaces-harness-ts/space-actions';
import { activeSpaceVisible } from '@libs/spaces-harness-ts/spaces-ui-reads';
import { openFriendsList } from './friends-actions';
import { friendLiveBadgeVisible } from './friends-ui-reads';
import { blockPerson, openPersonFromSearch } from './person-actions';

export function sameActor(expected: Actor, given: Actor, step: string): void {
  if (expected !== given) {
    throw new Error(`${step}: expected ${expected}'s profile, got ${given}'s`);
  }
}

export async function accountId(
  w: HarnessWorld,
  actor: Actor
): Promise<string> {
  const id = await w.s.read(accountIdOf, actor);
  if (id === null) throw new Error(`${actor} has no account`);
  return id;
}

export async function block(
  w: HarnessWorld,
  actor: Actor,
  other: Actor
): Promise<void> {
  await w.s.apply(focusActor, actor);
  if (await w.s.read(activeSpaceVisible, actor))
    await w.s.apply(closeSpaceScreen, actor);
  await w.s.apply(backToTabs, actor);
  const username = rememberedUsername(w, other);
  await w.s.apply(openPersonFromSearch, actor, username);
  await w.s.apply(blockPerson, actor, username);
}

export async function untilShownLive(
  w: HarnessWorld,
  actor: Actor,
  host: Actor,
  maxMs?: number
): Promise<void> {
  const hostId = await accountId(w, host);
  await w.s.apply(focusActor, actor);
  await w.s.apply(openFriendsList, actor);
  await w.s.until(
    (surf: ProductHarness) => friendLiveBadgeVisible(surf, actor, hostId),
    maxMs === undefined ? undefined : { maxMs }
  );
}
