import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { signedInAccountOf } from '@libs/harness-ts/identity';
import { actorUsername } from '@libs/harness-ts/run-scope';
import { backToTabs } from '@libs/harness-ts/shell-actions';
import {
  openProfileEdit,
  setUsername,
} from '@libs/profile-harness-ts/profile-actions';
import {
  nameEveryoneSeesOf,
  readProfileTabUsername,
} from '@libs/profile-harness-ts/profile-ui-reads';
import { searchUsername } from '@libs/search-harness-ts/search-actions';
import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import { addFriend } from './friends-actions';
import { pendingRequestStored } from './relationship-reads';

export function actorUsernameOf(
  s: ProductHarness,
  actor: string
): Promise<string> {
  return Promise.resolve(actorUsername(s, actor));
}

/** The reads and actions that give an actor a usable, named account. */
export type NamedFriendSteps = {
  readonly needsSignIn: (actor: string) => Promise<boolean>;
  readonly signIn: (actor: string) => Promise<void>;
  readonly backToTabs: (actor: string) => Promise<void>;
  readonly username: (actor: string) => Promise<string>;
  readonly profileTabUsername: (actor: string) => Promise<string | null>;
  readonly editUsername: (actor: string, username: string) => Promise<void>;
};

/** The named-friend steps plus the request flow between two actors. */
export type FriendRequestSteps = NamedFriendSteps & {
  readonly waitForSharedName: (
    actor: string,
    pred: (sharedName: string | null) => boolean
  ) => Promise<void>;
  readonly search: (from: string, to: string) => Promise<void>;
  readonly addFriend: (from: string, to: string) => Promise<void>;
  readonly waitForPendingRequest: (from: string, to: string) => Promise<void>;
};

function namedFriendSteps(
  harness: Pick<Run<ProductHarness>, 'read' | 'apply'>
): NamedFriendSteps {
  return {
    needsSignIn: async (actor) =>
      (await harness.read(signedInAccountOf, actor)) === null,
    signIn: (actor) => harness.apply(signInWithGoogle, actor),
    backToTabs: (actor) => harness.apply(backToTabs, actor),
    username: (actor) => harness.read(actorUsernameOf, actor),
    profileTabUsername: (actor) => harness.read(readProfileTabUsername, actor),
    editUsername: async (actor, username) => {
      await harness.apply(openProfileEdit, actor);
      await harness.apply(setUsername, actor, username);
    },
  };
}

function friendRequestSteps(harness: Run<ProductHarness>): FriendRequestSteps {
  return {
    ...namedFriendSteps(harness),
    waitForSharedName: async (actor, pred) => {
      await harness.until((s) => nameEveryoneSeesOf(s, actor), {
        pred,
        maxMs: 10_000,
      });
    },
    search: (from, to) => harness.apply(searchUsername, from, to),
    addFriend: (from, to) => harness.apply(addFriend, from, to),
    waitForPendingRequest: async (from, to) => {
      await harness.until((s) => pendingRequestStored(s, from, to));
    },
  };
}

export async function prepareNamedFriendWith(
  steps: NamedFriendSteps,
  actor: string
): Promise<void> {
  if (await steps.needsSignIn(actor)) await steps.signIn(actor);
  await steps.backToTabs(actor);
  const username = await steps.username(actor);
  if ((await steps.profileTabUsername(actor)) !== username)
    await steps.editUsername(actor, username);
}

export async function prepareNamedFriend(
  harness: Pick<Run<ProductHarness>, 'read' | 'apply'>,
  actor: string
): Promise<void> {
  await prepareNamedFriendWith(namedFriendSteps(harness), actor);
}

export async function setupFriendRequestWith(
  steps: FriendRequestSteps,
  from: string,
  to: string
): Promise<void> {
  for (const actor of [from, to]) {
    await prepareNamedFriendWith(steps, actor);
    const username = await steps.username(actor);
    await steps.waitForSharedName(
      actor,
      (sharedName) => sharedName === username
    );
  }
  await steps.search(from, to);
  await steps.addFriend(from, to);
  await steps.waitForPendingRequest(from, to);
}

export async function setupFriendRequest(
  harness: Run<ProductHarness>,
  from: string,
  to: string
): Promise<void> {
  await setupFriendRequestWith(friendRequestSteps(harness), from, to);
}
