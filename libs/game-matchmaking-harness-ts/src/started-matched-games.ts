import { scenarioAction } from '@libs/harness-ts/actor-ui';
import sql, { bulk } from '@pkgs/sql-root-shared-ts/sql';
import { runSqlChunks } from '@pkgs/sql-root-shared-ts/sql-batches';
import { multiplayerFixture } from './multiplayer-fixtures-core';

export type StartedMatchedGames = {
  readonly count: number;
  readonly fen: string;
  readonly atMs: number;
};

export const givenStartedMatchedGames = scenarioAction({
  name: 'givenStartedMatchedGames',
  act: (s, actor: string, started: StartedMatchedGames) =>
    multiplayerFixture(s, actor, async (tx, env) => {
      const iso = new Date(started.atMs).toISOString();
      const rows = Array.from({ length: started.count }, (_, index) => {
        const id = env.createId();
        const opponent = `stand-in-${String(index)}`;
        const [white, black] =
          index % 2 === 0 ? [opponent, env.actorId] : [env.actorId, opponent];
        return [
          id,
          id,
          white,
          black,
          started.fen,
          '',
          0,
          '',
          'draw',
          'agreement',
          null,
          null,
          null,
          null,
          null,
          '',
          '',
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          iso,
          iso,
          null,
        ];
      });
      await runSqlChunks(rows, 20, async (chunk) => {
        await tx.run(sql`INSERT INTO chess_multiplayer_games
          (id, match_id, white_id, black_id, fen, pgn, revision, turn, outcome, reason, time_control,
            white_ms, black_ms, clock_at_ms, paused_at_ms, draw_offer_by, rematch_offer_by, rematch_of,
            white_rating, black_rating, white_rating_diff, black_rating_diff, red_id, blue_id, red_ms, blue_ms,
            red_rating, blue_rating, red_rating_diff, blue_rating_diff, draw_votes, rematch_votes, setup_ready,
            created_at, updated_at, deleted_at)
          VALUES ${bulk(chunk)}`);
      });
      return [env.actorId];
    }),
});

const DAY_MS = 86_400_000;

export function startOfToday(s: {
  readonly harness: { readonly clock: { now(): number } };
}): number {
  return Math.floor(s.harness.clock.now() / DAY_MS) * DAY_MS;
}
