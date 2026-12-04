import { expect, test } from 'bun:test';
import {
  type FriendRequestSteps,
  type NamedFriendSteps,
  prepareNamedFriendWith,
  setupFriendRequestWith,
} from '@libs/friends-harness-ts/setup-friend-request';

const OFFLINE_REFUSAL = 'Offline Alice cannot change her existing username';

test('an existing offline friend name requires no setup mutation', async () => {
  // regression: named-friend-offline-profile-read
  const applied: string[] = [];
  const steps: NamedFriendSteps = {
    needsSignIn: async () => false,
    signIn: async () => {
      throw new Error(OFFLINE_REFUSAL);
    },
    backToTabs: async () => {
      applied.push('backToTabs');
    },
    username: async (actor) => actor,
    profileTabUsername: async (actor) => actor,
    editUsername: async () => {
      throw new Error(OFFLINE_REFUSAL);
    },
  };
  await prepareNamedFriendWith(steps, 'alice');
  expect(applied).toEqual(['backToTabs']);
});

// regression: friend-request-before-shared-username
test("the sender's and recipient's new names are shared before search and the inbox use them", async () => {
  const shared = new Map<string, string>();
  let device = '';
  let waiting = false;
  const sharedName = () => shared.get(device) ?? '';
  const steps: FriendRequestSteps = {
    needsSignIn: async () => false,
    signIn: async () => {},
    backToTabs: async () => {},
    username: async (actor) => actor + '_03a863c3',
    profileTabUsername: async () => '',
    editUsername: async (actor) => {
      device = actor;
    },
    waitForSharedName: async (_actor, pred) => {
      if (waiting) return;
      expect(pred(sharedName())).toBe(false);
      shared.set(device, device + '_03a863c3');
      expect(pred(sharedName())).toBe(true);
    },
    search: async () => {
      expect([...shared.keys()]).toEqual(['alice', 'bob']);
      waiting = true;
    },
    addFriend: async () => {},
    waitForPendingRequest: async () => {},
  };
  await setupFriendRequestWith(steps, 'alice', 'bob');
  expect(waiting).toBe(true);
});
