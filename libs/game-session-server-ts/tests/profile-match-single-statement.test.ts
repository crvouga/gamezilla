import { expect, test } from 'bun:test';
import { multiplayerSessionQuery } from '@libs/game-matchmaking-shared-ts/multiplayer-session-query';
import { multiplayerSpaceQuery } from '@libs/game-matchmaking-shared-ts/multiplayer-space-query';
import { profileMatchRunners } from '@libs/game-session-server-ts/profile-match-runners';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';

test('profile match runners declare singleStatement to avoid per-query snapshot transactions', () => {
  const runners = profileMatchRunners(createTurnGames([]));
  expect(runners.length).toBe(3);
  for (const runner of runners) {
    expect('singleStatement' in runner && runner.singleStatement).toBe(true);
  }
});

test('multiplayerSessionQuery and multiplayerSpaceQuery dispatch independent reads concurrently', async () => {
  const trackConcurrency = () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const db = {
      async query(statement: Sql<unknown>): Promise<Record<string, unknown>[]> {
        inFlight += 1;
        if (inFlight > maxInFlight) maxInFlight = inFlight;
        await Promise.resolve();
        await Promise.resolve();
        inFlight -= 1;
        if (statement.sql.includes('FROM spaces')) {
          return [
            { id: 'space-1', host_member_id: 'host-1', deleted_at: null },
          ];
        }
        return [];
      },
    };
    return { db, maxInFlight: () => maxInFlight };
  };

  const sessionTracker = trackConcurrency();
  await multiplayerSessionQuery.run(
    {
      db: sessionTracker.db,
      env: {
        actorId: 'alice',
        deviceId: 'dev-1',
        accountId: 'alice',
        isAnon: false,
        now: () => new Date(0),
      },
    },
    {}
  );
  expect(sessionTracker.maxInFlight()).toBeGreaterThanOrEqual(6);

  const spaceTracker = trackConcurrency();
  await multiplayerSpaceQuery.run(
    {
      db: spaceTracker.db,
      env: {
        actorId: 'alice',
        deviceId: 'dev-1',
        accountId: 'alice',
        isAnon: false,
        now: () => new Date(0),
      },
    },
    { spaceId: 'space-1' }
  );
  expect(spaceTracker.maxInFlight()).toBeGreaterThanOrEqual(3);
});
