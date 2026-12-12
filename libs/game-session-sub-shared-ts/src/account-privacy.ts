import {
  eraseMultiplayer,
  withdrawMultiplayer,
} from '@libs/game-matchmaking-shared-ts/account-privacy';
import type { AccountPrivacyContribution } from '@libs/sub-shared-ts/account-privacy';
import sql, { ident } from '@pkgs/sql-root-shared-ts/sql';
import { mapSqlPerTable } from '@pkgs/sql-root-shared-ts/sql-batches';
import { snapshotGameSessions } from './game-session-export';

const PERSONAL_TABLES = [
  'chess_multiplayer_players',
  'chess_opponent_searches',
  'chess_multiplayer_commands',
  'chess_multiplayer_ratings',
  'chess_multiplayer_setups',
  'chess_multiplayer_hands',
  'chess_game_session_seats',
  'game_lesson_completions',
] as const;
export const GAME_SESSION_PRIVACY: AccountPrivacyContribution = {
  name: 'game history and preferences',
  snapshot: async (ctx, rooms) => {
    const entries = await mapSqlPerTable(
      PERSONAL_TABLES,
      async (table) =>
        [
          table,
          await ctx.tx.query(
            sql<
              Record<string, unknown>
            >`SELECT * FROM ${ident(table)} WHERE owner_id = ${ctx.env.actorId}`
          ),
        ] as const
    );
    const rows: Record<string, unknown> = Object.fromEntries(entries);
    rows['chess_multiplayer_games'] = await ctx.tx.query(
      sql<
        Record<string, unknown>
      >`SELECT * FROM chess_multiplayer_games WHERE white_id = ${ctx.env.actorId} OR black_id = ${ctx.env.actorId} OR red_id = ${ctx.env.actorId} OR blue_id = ${ctx.env.actorId}`
    );
    rows['gameSessions'] = await snapshotGameSessions(ctx, rooms);
    return rows;
  },
  withdraw: withdrawMultiplayer,
  erase: async (ctx) => {
    await eraseMultiplayer(ctx);
    await ctx.tx.run(
      sql`UPDATE game_lesson_completions SET deleted_at = ${ctx.env.now().toISOString()} WHERE owner_id = ${ctx.env.actorId} AND deleted_at IS NULL`
    );
    await ctx.tx.run(sql`UPDATE chess_game_session_seats
      SET deleted_at = ${ctx.env.now().toISOString()}
      WHERE owner_id = ${ctx.env.actorId} AND deleted_at IS NULL`);
  },
};
