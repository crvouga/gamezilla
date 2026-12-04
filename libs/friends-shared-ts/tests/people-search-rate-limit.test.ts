// regression: people-search-rate-shared-server
// regression: people-search-rate-says-nobody
import { describe, expect, test } from 'bun:test';
import { searchProfiles } from '@libs/friends-shared-ts/search-profiles-query';
import {
  USER_SEARCH_RATE_LIMIT,
  USER_SEARCH_RATE_WINDOW_MS,
} from '@libs/user-search-shared-ts/user-search-types';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';

const VIEWER = 'account-shared-by-seed';

function steppingClock(start: number): () => Date {
  let at = start;
  return () => {
    const stamp = new Date(at);
    at += 1;
    return stamp;
  };
}

function searchCtx(now: () => Date, hits: { n: number }): QueryCtx {
  return {
    db: {
      query: async () => {
        hits.n += 1;
        return [];
      },
    },
    env: {
      actorId: VIEWER,
      deviceId: 'device',
      accountId: VIEWER,
      isAnon: false,
      now,
    },
  };
}

describe('people search rate limit', () => {
  test('a name already searched still runs after other names fill the budget', async () => {
    const hits = { n: 0 };
    const first = steppingClock(1_700_000_000_000);
    for (let i = 0; i < USER_SEARCH_RATE_LIMIT; i++) {
      await searchProfiles.run(searchCtx(first, hits), {
        query: `name${String(i)}`,
      });
    }
    expect(hits.n).toBe(USER_SEARCH_RATE_LIMIT);
    // regression: people-search-limit-false-empty
    await expect(
      searchProfiles.run(searchCtx(first, hits), { query: 'bob' })
    ).rejects.toThrow('Too many searches. Wait a minute and try again.');
    expect(hits.n).toBe(USER_SEARCH_RATE_LIMIT);
    await searchProfiles.run(searchCtx(first, hits), { query: 'name0' });
    expect(hits.n).toBe(USER_SEARCH_RATE_LIMIT + 1);

    const second = steppingClock(1_700_000_000_000);
    await searchProfiles.run(searchCtx(second, hits), { query: 'bob' });
    expect(hits.n).toBe(USER_SEARCH_RATE_LIMIT + 2);
  });
});

// regression: people-search-same-tick-bypasses-limit
test('searches within the same millisecond still consume the quota and recover at the window boundary', async () => {
  let nowMs = 1_700_000_000_000;
  const now = () => new Date(nowMs);
  const hits = { n: 0 };
  for (let index = 0; index < USER_SEARCH_RATE_LIMIT; index += 1) {
    await searchProfiles.run(searchCtx(now, hits), { query: `name${index}` });
  }
  await expect(
    searchProfiles.run(searchCtx(now, hits), { query: 'newname' })
  ).rejects.toThrow('Too many searches');
  expect(hits.n).toBe(USER_SEARCH_RATE_LIMIT);
  nowMs += USER_SEARCH_RATE_WINDOW_MS;
  await searchProfiles.run(searchCtx(now, hits), { query: 'newname' });
  expect(hits.n).toBe(USER_SEARCH_RATE_LIMIT + 1);
});
