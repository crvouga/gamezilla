import { expect, test } from 'bun:test';
import { multiplayerSessionQuery } from '@libs/game-matchmaking-shared-ts/multiplayer-session-query';
import { multiplayerSpaceQuery } from '@libs/game-matchmaking-shared-ts/multiplayer-space-query';
import { attachRequestReadScope } from '@pkgs/sql-client-root-shared-ts/statement-cache';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';

function createWaveCountingCtx(options?: {
  readonly onQuery?: (db: QueryCtx['db'], q: Sql<unknown>) => void;
}) {
  let waves = 0;
  let inFlight = 0;
  let statementCount = 0;
  const db: QueryCtx['db'] = attachRequestReadScope({
    query: async (q: Sql<unknown>) => {
      options?.onQuery?.(db, q);
      statementCount += 1;
      if (inFlight === 0) waves += 1;
      inFlight += 1;
      await Promise.resolve();
      await Promise.resolve();
      inFlight -= 1;
      return [];
    },
  });
  const ctx: QueryCtx = {
    db,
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
    getWaves: () => waves,
    getStatementCount: () => statementCount,
  };
}

test('chessMultiplayerSession runs all statements including participant profiles in a single wave', async () => {
  const tracker = createWaveCountingCtx();
  await multiplayerSessionQuery.run(tracker.ctx, {});
  expect(tracker.getStatementCount()).toBe(7);
  expect(tracker.getWaves()).toBe(1);
});

test('chessMultiplayerSpace runs all statements in a single wave', async () => {
  const tracker = createWaveCountingCtx();
  await multiplayerSpaceQuery.run(tracker.ctx, { spaceId: 'space-1' });
  expect(tracker.getWaves()).toBe(1);
});

test('chessMultiplayerSpace authorize preserves request read scope for permission caching', async () => {
  let clientConfigCalls = 0;
  const scopedDb: QueryCtx['db'] = attachRequestReadScope({
    query: async (q: Sql<unknown>) => {
      if (q.sql.includes('client_config')) clientConfigCalls += 1;
      return [];
    },
  });
  const ctx: QueryCtx = {
    db: scopedDb,
    env: {
      actorId: 'alice',
      accountId: 'alice',
      deviceId: 'device-1',
      isAnon: false,
      now: () => new Date('2026-12-09T00:00:00.000Z'),
    },
  };
  await multiplayerSpaceQuery.authorize?.(ctx, { spaceId: 'space-1' });
  await multiplayerSpaceQuery.authorize?.(ctx, { spaceId: 'space-2' });
  expect(clientConfigCalls).toBe(1);
});
