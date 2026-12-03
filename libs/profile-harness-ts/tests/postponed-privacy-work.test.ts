import '@libs/harness-ts/preload';

import { expect, test } from 'bun:test';
import {
  askForExport,
  confirmDeletion,
  proveAccount,
  runPrivacyJobs,
} from '@libs/account-privacy-harness-ts/privacy-actions';
import {
  privacyNotice,
  privacyStatus,
} from '@libs/account-privacy-harness-ts/privacy-reads';
import { signedInAccountOf } from '@libs/harness-ts/identity';
import { openHarness } from './open-profile-harness';

// regression: outbox-postponed-event-delivered-at-once
test('a confirmed deletion is not erased by the next outbox drain', async () => {
  await using s = await openHarness();
  await s.apply(proveAccount, 'alice');
  const accountId = String(await s.read(signedInAccountOf, 'alice'));
  await s.apply(confirmDeletion, 'alice');
  await s.apply(runPrivacyJobs);
  expect(await s.read(privacyStatus, accountId)).toMatchObject({
    deletion: 'Deleting',
  });
}, 240_000);

// regression: outbox-postponed-event-delivered-at-once
test('a requested export is shown as being prepared before it is prepared', async () => {
  await using s = await openHarness();
  await s.apply(proveAccount, 'alice');
  await s.apply(askForExport, 'alice');
  expect(
    await s.read(privacyNotice, 'alice', 'privacy-export-preparing')
  ).toContain('within 24 hours');
}, 240_000);
