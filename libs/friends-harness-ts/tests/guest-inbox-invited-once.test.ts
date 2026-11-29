import { expect, test } from 'bun:test';
import { signInAsked } from '@libs/harness-ts/auth-actions';
import {
  dismissSignInInvitation,
  inboxAsksToSignIn,
  openInbox,
} from '@libs/notifications-harness-ts/notifications-actions';
import { openSpacesTab } from '@libs/spaces-harness-ts/space-actions';
import { openHarness } from './open-friends-harness';

// regression: guest-inbox-sign-in-reopens-every-visit — a guest who had
// already declined the sign-in invitation got the same dialog over the
// inbox on every later visit to the tab.
test('a guest is invited to sign in on first opening the inbox and is not interrupted on returning to it', async () => {
  await using s = await openHarness();
  await s.apply(openInbox, 'alice');
  await s.until((h) => signInAsked(h, 'alice'));
  await s.apply(dismissSignInInvitation, 'alice');
  expect(await s.read(inboxAsksToSignIn, 'alice')).toBe(true);

  await s.apply(openSpacesTab, 'alice');
  await s.apply(openInbox, 'alice');
  expect(await s.read(inboxAsksToSignIn, 'alice')).toBe(true);
  expect(await s.read(signInAsked, 'alice')).toBe(false);
}, 60_000);
