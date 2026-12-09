import { decideForActor } from '@libs/permissions-shared-ts/decide-for-actor';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { profilesByIds } from '@libs/profile-shared-ts/profiles-by-ids-query';
import { storedSpacePresence } from '@libs/spaces-shared-ts/stored-space-presence';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import { z } from 'zod';

function isRecordRow<T extends Record<string, unknown>>(
  row: unknown
): row is T {
  return typeof row === 'object' && row !== null && !Array.isArray(row);
}

async function queryRecordRows<T extends Record<string, unknown>>(
  ctx: QueryCtx,
  query: Sql<T>
): Promise<T[]> {
  const rows = await ctx.db.query(query);
  if (!rows.every(isRecordRow<T>)) {
    throw new Error('multiplayer space query returned a non-record row');
  }
  return rows;
}

export const multiplayerSpaceQuery = defineQuery({
  name: 'chessMultiplayerSpace',
  params: z.object({ spaceId: z.string().min(1) }),
  entryChannel: (params) => [`room:${params.spaceId}`],
  sampleParams: { spaceId: 'friday-chess' },
  async authorize(ctx, params) {
    const db = {
      query: <T extends Record<string, unknown>>(query: Sql<T>) =>
        queryRecordRows(ctx, query),
    };
    const actor = {
      memberId: ctx.env.actorId,
      accountId: ctx.env.accountId ?? null,
      deviceId: ctx.env.deviceId ?? ctx.env.actorId,
    };
    const spacePresence = await storedSpacePresence(db, params.spaceId, actor);
    const nowMs = ctx.env.now().getTime();
    return (
      await decideForActor(db, {
        identity: ctx.env,
        key: PERMISSION.gameMultiplayerWatch,
        nowMs,
        clientAtMs: nowMs,
        scope: { spacePresence },
      })
    ).allowed;
  },
  async run(ctx, params) {
    const spaces = await ctx.db.query(sql<{
      host_member_id: string;
    }>`SELECT id, host_member_id, deleted_at FROM spaces
      WHERE id = ${params.spaceId}`);
    const hostId = String(spaces[0]?.['host_member_id'] ?? '');
    const [players, games, searches] = await Promise.all([
      ctx.db.query(
        sql`SELECT * FROM chess_multiplayer_players WHERE owner_id = ${hostId}`
      ),
      ctx.db.query(sql`SELECT g.* FROM chess_multiplayer_games AS g
      JOIN chess_multiplayer_players AS p ON p.game_id = g.id
      WHERE p.owner_id = ${hostId}`),
      ctx.db.query(
        sql`SELECT * FROM chess_opponent_searches WHERE owner_id = ${hostId}`
      ),
    ]);
    const ids = games
      .flatMap((game) => [
        game['white_id'],
        game['black_id'],
        game['red_id'],
        game['blue_id'],
      ])
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    const profiles = await profilesByIds.run(ctx, {
      ids: ids.length > 0 ? ids : ['__no_match_profile__'],
    });
    return {
      ...profiles,
      chess_multiplayer_players: players,
      chess_multiplayer_games: games,
      chess_opponent_searches: searches,
    };
  },
});
