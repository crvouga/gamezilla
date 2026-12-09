import { expect, test } from 'bun:test';
import { recommendedFriendsRunner } from '@libs/friends-server-ts/recommended-friends-runner';
import { userActivityFeedRunner } from '@libs/friends-server-ts/social-activity-runners';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { isComputedResult } from '@pkgs/sync-engine-shared-ts/result-query';

test('recommendedFriendsRunner scopes mutual_counts and shared_space_counts to candidate_profiles and pipelines independent reads', async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const sqlStatements: string[] = [];
  const db = {
    async query(statement: Sql<unknown>): Promise<Record<string, unknown>[]> {
      sqlStatements.push(statement.sql);
      inFlight += 1;
      if (inFlight > maxInFlight) maxInFlight = inFlight;
      await Promise.resolve();
      await Promise.resolve();
      inFlight -= 1;
      return [];
    },
  };
  await recommendedFriendsRunner.run(
    {
      db,
      env: {
        actorId: 'viewer-1',
        deviceId: 'dev-1',
        accountId: 'viewer-1',
        isAnon: false,
        now: () => new Date(0),
      },
    },
    { limit: 10 }
  );
  expect(maxInFlight).toBeGreaterThanOrEqual(2);
  const candidateSql = sqlStatements.find((s) => s.includes('mutual_counts'));
  expect(candidateSql).toBeDefined();
  const mutualSection =
    candidateSql
      ?.split('mutual_counts AS (')[1]
      ?.split('shared_space_counts AS (')[0] ?? '';
  const sharedSection =
    candidateSql
      ?.split('shared_space_counts AS (')[1]
      ?.split('GROUP BY su2.user_id')[0] ?? '';
  expect(mutualSection).toContain('candidate_profiles');
  expect(sharedSection).toContain('candidate_profiles');
});

test('userActivityFeedRunner pipelines visibility checks concurrently for non-self views', async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const db = {
    async query(statement: Sql<unknown>): Promise<Record<string, unknown>[]> {
      inFlight += 1;
      if (inFlight > maxInFlight) maxInFlight = inFlight;
      await Promise.resolve();
      await Promise.resolve();
      inFlight -= 1;
      if (statement.sql.includes('profile_privacy_settings')) {
        return [{ account_private: true, activity_visibility: 'nobody' }];
      }
      return [];
    },
  };
  const result = await userActivityFeedRunner.run(
    {
      db,
      env: {
        actorId: 'viewer-1',
        deviceId: 'dev-1',
        accountId: 'viewer-1',
        isAnon: false,
        now: () => new Date(0),
      },
    },
    { userId: 'target-2' }
  );
  const feed = isComputedResult(result) ? result.value : result;
  expect(feed.restricted).toBe(true);
  expect(maxInFlight).toBeGreaterThanOrEqual(3);
});
