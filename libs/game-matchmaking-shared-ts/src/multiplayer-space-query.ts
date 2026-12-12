import { decideForActor } from '@libs/permissions-shared-ts/decide-for-actor';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { storedSpacePresence } from '@libs/spaces-shared-ts/stored-space-presence';
import { propagateRequestMeta } from '@pkgs/sql-client-root-shared-ts/statement-cache';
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
    const db = propagateRequestMeta(ctx.db, {
      query: <T extends Record<string, unknown>>(query: Sql<T>) =>
        queryRecordRows(ctx, query),
    });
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
    const [players, games, searches, profiles] = await Promise.all([
      ctx.db.query(sql`
        SELECT p.* FROM chess_multiplayer_players AS p
        INNER JOIN spaces AS s ON s.id = ${params.spaceId} AND p.owner_id = s.host_member_id
        ORDER BY p.id
      `),
      ctx.db.query(sql`
        SELECT g.* FROM chess_multiplayer_games AS g
        INNER JOIN chess_multiplayer_players AS p ON p.game_id = g.id
        INNER JOIN spaces AS s ON s.id = ${params.spaceId} AND p.owner_id = s.host_member_id
        ORDER BY g.id
      `),
      ctx.db.query(sql`
        SELECT os.* FROM chess_opponent_searches AS os
        INNER JOIN spaces AS s ON s.id = ${params.spaceId} AND os.owner_id = s.host_member_id
        ORDER BY os.id
      `),
      ctx.db.query(sql`
        WITH space_games AS (
          SELECT g.white_id, g.black_id, g.red_id, g.blue_id
          FROM chess_multiplayer_games AS g
          INNER JOIN chess_multiplayer_players AS p ON p.game_id = g.id
          INNER JOIN spaces AS s ON s.id = ${params.spaceId} AND p.owner_id = s.host_member_id
        ),
        participant_ids AS (
          SELECT white_id AS id FROM space_games WHERE white_id IS NOT NULL AND white_id <> ''
          UNION
          SELECT black_id AS id FROM space_games WHERE black_id IS NOT NULL AND black_id <> ''
          UNION
          SELECT red_id AS id FROM space_games WHERE red_id IS NOT NULL AND red_id <> ''
          UNION
          SELECT blue_id AS id FROM space_games WHERE blue_id IS NOT NULL AND blue_id <> ''
        )
        SELECT p.id, p.created_at, p.updated_at,
          CASE WHEN p.deleted_at IS NULL THEN p.username ELSE '' END AS username,
          CASE WHEN p.deleted_at IS NULL THEN p.username_norm ELSE NULL END AS username_norm,
          CASE WHEN p.deleted_at IS NULL THEN p.avatar_config ELSE NULL END AS avatar_config,
          CASE WHEN p.deleted_at IS NULL THEN p.account_kind ELSE NULL END AS account_kind,
          p.username_changed_at, p.deleted_at
        FROM profile AS p
        INNER JOIN participant_ids AS pid ON pid.id = p.id
        ORDER BY p.id
      `),
    ]);
    return {
      profile: profiles,
      chess_multiplayer_players: players,
      chess_multiplayer_games: games,
      chess_opponent_searches: searches,
    };
  },
});
