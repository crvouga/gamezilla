import { scenarioAction } from '@libs/harness-ts/actor-ui';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { notifyChannels } from '@pkgs/sync-engine-server-ts/notify-channels';
import { prepareSyntheticMatch } from './synthetic-match-fixtures';
import { completeSyntheticGame } from './synthetic-population-control-actions';
import { givenSyntheticUser } from './synthetic-user-fixtures';

export const givenEverySyntheticUserPaused = scenarioAction({
  name: 'givenEverySyntheticUserPaused',
  act: async (s) => {
    await Promise.resolve(givenSyntheticUser.act(s, 'Cedar', false));
    const db = s.harness.serverSql.sqlClient;
    await db.run(
      sql`UPDATE population_users SET paused = ${true} WHERE deleted_at IS NULL`
    );
    if (s.harness.server.events !== null)
      await notifyChannels({
        pubsub: s.harness.server.events,
        sql: db,
        tables: ['population_users'],
        topics: [],
        now: s.harness.clock.now,
        label: 'synthetic-population-paused-fixture',
      });
  },
});

export const givenFinishedGameAgainst = scenarioAction({
  name: 'givenFinishedGameAgainst',
  act: async (s, game: string, name: string) => {
    if (name !== 'Cedar')
      throw new Error(`Only Cedar can have played a person, not ${name}`);
    await prepareSyntheticMatch(s, game);
    await Promise.resolve(completeSyntheticGame.act(s));
  },
});
