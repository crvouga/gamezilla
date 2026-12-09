import { expect, test } from 'bun:test';
import { friendships } from '@libs/friends-shared-ts/friendships-query';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';

function createWaveTracker(): {
  readonly ctx: QueryCtx;
  readonly getMaxConcurrency: () => number;
  readonly getStatementCount: () => number;
} {
  let inFlight = 0;
  let maxConcurrency = 0;
  let statementCount = 0;
  const ctx: QueryCtx = {
    db: {
      query: async (_q: Sql<unknown>) => {
        statementCount += 1;
        inFlight += 1;
        if (inFlight > maxConcurrency) maxConcurrency = inFlight;
        await Promise.resolve();
        await Promise.resolve();
        inFlight -= 1;
        return [];
      },
    },
    env: {
      actorId: 'alice',
      accountId: 'alice',
      deviceId: 'device-1',
      isAnon: false,
      now: () => new Date('2026-12-09T00:00:00.000Z'),
    },
  };
  return {
    ctx,
    getMaxConcurrency: () => maxConcurrency,
    getStatementCount: () => statementCount,
  };
}

test('friendships issues friendship and peer-profile queries in a single concurrent wave', async () => {
  const tracker = createWaveTracker();
  await friendships.run(tracker.ctx, {});
  expect(tracker.getStatementCount()).toBe(2);
  expect(tracker.getMaxConcurrency()).toBe(2);
});
