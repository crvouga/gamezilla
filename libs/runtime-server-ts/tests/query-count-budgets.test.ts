import { expect, test } from 'bun:test';
import { extractAppWorkload } from '@libs/runtime-server-ts/app-workload';
import { APP_QUERIES } from '@libs/runtime-shared-ts/app-queries';
import { isResultQuery } from '@pkgs/sync-engine-shared-ts/queries-types';

const MAX_STATEMENTS_ANY_QUERY = 9;

const QUERY_STATEMENT_BUDGETS: Readonly<Record<string, number>> = {
  mySpaces: 1,
  recommendedSpaces: 1,
  recommendedFriends: 3,
  userActivityFeed: 5,
  userFriendsList: 3,
  userProfileView: 9,
  puzzleContentEditions: 1,
  puzzleContentPlatformPacks: 1,
  puzzleContentPublished: 1,
  puzzleContentPackItems: 1,
  puzzleContentDocumentsById: 1,
  profilesByIds: 1,
  friendships: 2,
  friendRequests: 1,
  userBlocks: 1,
  ownAccountDevices: 1,
  spaceByLink: 1,
};

const SHARED_CACHED_CONTENT_QUERIES = [
  'puzzleContentEditions',
  'puzzleContentPackItems',
  'puzzleContentPlatformPacks',
  'puzzleContentPublished',
] as const;

const PRIVATE_CONTENT_QUERIES = [
  'puzzleContentDocumentsById',
  'puzzleContentDraftCopies',
  'puzzleContentOwned',
] as const;

test('every registered app query stays within its SQL statement-count budget', async () => {
  const manifest = await extractAppWorkload();
  const counts = new Map(
    manifest.queries.map((q) => [q.name, q.statements.length])
  );
  for (const [name, ceiling] of Object.entries(QUERY_STATEMENT_BUDGETS)) {
    const actual = counts.get(name);
    expect(actual).toBeDefined();
    expect(actual ?? 0).toBeLessThanOrEqual(ceiling);
  }
  const overGlobalCeiling = manifest.queries
    .filter((q) => q.statements.length > MAX_STATEMENTS_ANY_QUERY)
    .map((q) => `${q.name}: ${String(q.statements.length)}`);
  expect(overGlobalCeiling).toEqual([]);
});

test('public puzzle content queries share cache topics while private queries stay unshared', () => {
  for (const name of SHARED_CACHED_CONTENT_QUERIES) {
    const def = APP_QUERIES[name];
    expect(def).toBeDefined();
    if (def === undefined || isResultQuery(def)) {
      throw new Error(`expected entity QueryDef for ${name}`);
    }
    expect(def.sharedCacheTopic).toBeDefined();
  }
  for (const name of PRIVATE_CONTENT_QUERIES) {
    const def = APP_QUERIES[name];
    expect(def).toBeDefined();
    if (def === undefined || isResultQuery(def)) {
      throw new Error(`expected entity QueryDef for ${name}`);
    }
    expect(def.sharedCacheTopic).toBeUndefined();
  }
});
