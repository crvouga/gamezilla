import { expect, test } from 'bun:test';
import { refreshMembership } from '@libs/billing-client-ts/refresh-membership';

test('a membership the provider confirms is read into the app', async () => {
  // regression: billing-subscribed-shows-free
  let refreshed = 0;
  const confirmed = await refreshMembership({
    ask: async () => true,
    refresh: () => {
      refreshed += 1;
    },
  });
  expect(confirmed).toBe(true);
  expect(refreshed).toBe(1);
});

test('no live membership at the provider leaves the app as it is', async () => {
  let refreshed = 0;
  const confirmed = await refreshMembership({
    ask: async () => false,
    refresh: () => {
      refreshed += 1;
    },
  });
  expect(confirmed).toBe(false);
  expect(refreshed).toBe(0);
});

test('a failed request is a missed check, never a crash', async () => {
  let refreshed = 0;
  const confirmed = await refreshMembership({
    ask: async () => {
      throw new Error('network down');
    },
    refresh: () => {
      refreshed += 1;
    },
  });
  expect(confirmed).toBe(false);
  expect(refreshed).toBe(0);
});
