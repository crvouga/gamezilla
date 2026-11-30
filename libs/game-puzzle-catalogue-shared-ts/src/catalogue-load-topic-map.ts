import { puzzleManagementAudience } from '@libs/permissions-shared-ts/puzzle-management-audience';
import type { TopicMap } from '@pkgs/sync-engine-shared-ts/topic-map';

export const CATALOGUE_LOAD_TOPIC_MAP = {
  chess_puzzle_load: {
    async topics(row, ctx, db) {
      if (db === undefined)
        return [`user:${String(row['requested_by'] ?? ctx.actorId)}`];
      return (await puzzleManagementAudience(db)).map((id) => `user:${id}`);
    },
  },
} satisfies TopicMap;
