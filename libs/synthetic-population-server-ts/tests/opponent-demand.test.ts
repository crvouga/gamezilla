import { expect, test } from 'bun:test';
import { AUTH_TABLES } from '@libs/auth-shared-ts/tables';
import { MULTIPLAYER_TABLES } from '@libs/game-matchmaking-shared-ts/multiplayer-tables';
import {
  WAITING_GRACE_MS,
  waitingOpponentsFor,
} from '@libs/synthetic-population-server-ts/opponent-demand';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';
import { reconcileSqliteSchema } from '@pkgs/db-schema-sqlite-shared-ts/reconcile-sqlite-schema';
import { matchmakingWaiting } from '@pkgs/matchmaking-sql-shared-ts/tables';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  type PopulationFixture,
  usingPopulation,
} from './synthetic-population-fixture';

const GAME = 'some-game';

async function availableSyntheticUser(f: PopulationFixture): Promise<string> {
  await reconcileSqliteSchema(
    f.db,
    registerTables([...AUTH_TABLES, ...MULTIPLAYER_TABLES, matchmakingWaiting])
  );
  const assignment = await f.claim(present(f.workers[0], 'f.workers[0]'));
  const userId = assignment.lease.userId;
  await f.db.run(sql`
    UPDATE population_users
    SET account_id = ${f.createId()}, activity = ${'browsing'}, personality = ${'{}'}
    WHERE id = ${userId}
  `);
  return userId;
}

async function lookingForGame(
  f: PopulationFixture,
  owner: { readonly synthetic: boolean },
  timeControl: string,
  joinedAtMs: number
): Promise<void> {
  const ownerId = f.createId();
  const searchId = f.createId();
  const now = new Date(f.clock.now()).toISOString();
  await f.db.run(sql`
    INSERT INTO auth_users (id, created_at, updated_at, is_anon, synthetic_at)
    VALUES (${ownerId}, ${now}, ${now}, ${false}, ${owner.synthetic ? now : null})
  `);
  await f.db.run(sql`
    INSERT INTO matchmaking_waiting (id, owner_id, joined_at, data, created_at, updated_at)
    VALUES (${searchId}, ${ownerId}, ${joinedAtMs}, ${JSON.stringify({ 'matchmaking/pool': `${GAME}.ranked` })}, ${now}, ${now})
  `);
  await f.db.run(sql`
    INSERT INTO chess_opponent_searches (id, owner_id, search_id, standing, joined_at_ms, time_control, created_at, updated_at)
    VALUES (${f.createId()}, ${ownerId}, ${searchId}, ${'waiting'}, ${joinedAtMs}, ${timeControl}, ${now}, ${now})
  `);
}

// regression: synthetic-population-answers-synthetic-monitor
test('a Synthetic User leaves a synthetic monitor looking and becomes the opponent of the person looking', async () => {
  await usingPopulation(1, {}, async (f) => {
    const userId = await availableSyntheticUser(f);
    const before = f.clock.now() - WAITING_GRACE_MS - 1_000;
    await lookingForGame(f, { synthetic: true }, '1+0', before - 1_000);
    await lookingForGame(f, { synthetic: false }, '5+0', before);

    const demand = await waitingOpponentsFor(f.db, f.ports, userId);

    expect(demand).toEqual({
      mine: [{ gameId: GAME, timeControl: '5+0' }],
      reserved: [],
    });
  });
});

test('a Synthetic User does not answer a search made only by a synthetic monitor', async () => {
  await usingPopulation(1, {}, async (f) => {
    const userId = await availableSyntheticUser(f);
    const before = f.clock.now() - WAITING_GRACE_MS - 1_000;
    await lookingForGame(f, { synthetic: true }, '5+0', before);

    expect(await waitingOpponentsFor(f.db, f.ports, userId)).toEqual({
      mine: [],
      reserved: [],
    });
  });
});
