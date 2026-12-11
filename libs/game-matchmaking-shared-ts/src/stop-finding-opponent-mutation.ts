import { replayOpponentSearchReceipt } from '@libs/game-matchmaking-search-shared-ts/opponent-search-receipt';
import { OPPONENT_SEARCH_SCHEMA } from '@libs/game-matchmaking-search-shared-ts/search-config';
import { requireInMutation } from '@libs/permissions-shared-ts/mutation-permission';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { SearchCommands } from '@pkgs/matchmaking-sql-shared-ts/search-commands';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { z } from 'zod';
import {
  multiplayerSpaceControl,
  requireOwnedMultiplayerDeviceControl,
} from './multiplayer-device-control';
import { projectOpponentSearch } from './search-projection';

export const stopFindingOpponentMutation = defineMutation({
  name: 'stopFindingChessOpponent',
  requiresOnline: true,
  pendingUx: 'pending',
  args: z.object({
    requestId: z.string().min(1),
    searchId: z.string().min(1),
    spaceId: z.string().min(1).optional(),
    spaceControl: multiplayerSpaceControl.optional(),
  }),
  async run(ctx, args) {
    await requireInMutation(ctx, PERMISSION.matchmakingStop);
    if (await replayOpponentSearchReceipt(ctx, args.requestId, 'stop')) return;
    if (ctx.env.serverNow === undefined) {
      const waits = await ctx.tx.query(sql<{
        id: string;
      }>`SELECT id FROM chess_opponent_searches
        WHERE owner_id = ${ctx.env.actorId} AND search_id = ${args.searchId} AND standing = 'waiting' AND deleted_at IS NULL`);
      if (waits.length === 0)
        throw new MutationError(
          'CHESS_NO_SEARCH',
          'You have no opponent search to stop.'
        );
      return;
    }
    const now = () =>
      present(ctx.env.serverNow, 'ctx.env.serverNow')().getTime();
    await requireOwnedMultiplayerDeviceControl(ctx, args);
    const result = await new SearchCommands(ctx.tx, {
      now,
      schema: OPPONENT_SEARCH_SCHEMA,
    }).stop({
      ownerId: ctx.env.actorId,
      requestId: args.requestId,
      participantId: args.searchId,
    });
    if (!result.removed) {
      const iso = new Date(now()).toISOString();
      const repaired = await ctx.tx.query(sql<{ id: string }>`
        UPDATE chess_opponent_searches SET standing = 'ended', updated_at = ${iso}
        WHERE owner_id = ${ctx.env.actorId} AND search_id = ${args.searchId}
          AND standing = 'waiting' AND deleted_at IS NULL RETURNING id`);
      if (repaired.length === 0)
        throw new MutationError(
          'CHESS_NO_SEARCH',
          'You have no opponent search to stop.'
        );
    }
    await projectOpponentSearch(ctx.tx, ctx.env.actorId, now());
  },
});
