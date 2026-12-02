import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

export type SeedMultiplayerGame = Pick<
  MultiplayerGame,
  'id' | 'white_id' | 'black_id' | 'outcome'
> &
  Partial<MultiplayerGame>;

const DEFAULTS = {
  red_id: null,
  blue_id: null,
  fen: 'reference:4',
  pgn: '',
  revision: 4,
  turn: '',
  reason: null,
  time_control: null,
  white_ms: null,
  black_ms: null,
  red_ms: null,
  blue_ms: null,
  clock_at_ms: null,
  paused_at_ms: null,
  draw_offer_by: null,
  rematch_offer_by: null,
  rematch_of: null,
  white_rating: null,
  black_rating: null,
  white_rating_diff: null,
  black_rating_diff: null,
  setup_ready: null,
};

// Inserts one matched game row with the columns the matchmaking reads use.
export async function seedMultiplayerGame(
  db: SqlClient,
  input: SeedMultiplayerGame
): Promise<void> {
  const row = { ...DEFAULTS, ...input };
  await db.run(sql`INSERT INTO chess_multiplayer_games
    (id, white_id, black_id, red_id, blue_id, fen, pgn, revision, turn, outcome, reason, time_control,
      white_ms, black_ms, red_ms, blue_ms, clock_at_ms, paused_at_ms, draw_offer_by, rematch_offer_by,
      rematch_of, white_rating, black_rating, white_rating_diff, black_rating_diff, setup_ready)
    VALUES (${row.id}, ${row.white_id}, ${row.black_id}, ${row.red_id}, ${row.blue_id}, ${row.fen}, ${row.pgn},
      ${row.revision}, ${row.turn}, ${row.outcome}, ${row.reason}, ${row.time_control},
      ${row.white_ms}, ${row.black_ms}, ${row.red_ms}, ${row.blue_ms}, ${row.clock_at_ms}, ${row.paused_at_ms},
      ${row.draw_offer_by}, ${row.rematch_offer_by}, ${row.rematch_of}, ${row.white_rating}, ${row.black_rating},
      ${row.white_rating_diff}, ${row.black_rating_diff}, ${row.setup_ready})`);
}
