import { expect, test } from 'bun:test';
import { signInAsked } from '@libs/harness-ts/auth-actions';
import {
  inboxAsksToSignIn,
  openInbox,
} from '@libs/notifications-harness-ts/notifications-actions';
import { openSpacesTab } from '@libs/spaces-harness-ts/space-actions';
import { openHarness } from './open-friends-harness';

// regression: guest-inbox-sign-in-reopens-every-visit
test('opening the inbox as a guest shows the sign-in prompt in the screen and never opens a sign-in dialog', async () => {
  await using s = await openHarness();
  await s.apply(openInbox, 'alice');
  expect(await s.read(inboxAsksToSignIn, 'alice')).toBe(true);
  expect(await s.read(signInAsked, 'alice')).toBe(false);

  await s.apply(openSpacesTab, 'alice');
  await s.apply(openInbox, 'alice');
  expect(await s.read(inboxAsksToSignIn, 'alice')).toBe(true);
  expect(await s.read(signInAsked, 'alice')).toBe(false);
}, 60_000);
