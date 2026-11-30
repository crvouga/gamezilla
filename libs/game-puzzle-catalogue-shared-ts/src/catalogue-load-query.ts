import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { queryRequires } from '@libs/permissions-shared-ts/query-permission';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { z } from 'zod';
import {
  CATALOGUE_LOAD_QUERY,
  catalogueLoadId,
  catalogueNamespaceSchema,
} from './catalogue-load';

/** One game's catalogue load, for the people who manage puzzles. */
export const catalogueLoadQuery = defineQuery({
  name: CATALOGUE_LOAD_QUERY,
  params: z.object({ namespace: catalogueNamespaceSchema }),
  sampleParams: { namespace: '' },
  limit: 1,
  entryChannel: (_params, ctx) => [`user:${ctx.actorId}`],
  authorize: queryRequires(PERMISSION.puzzlesManage),
  async run(ctx, { namespace }) {
    return {
      chess_puzzle_load: await ctx.db.query(
        sql`SELECT * FROM chess_puzzle_load WHERE id = ${catalogueLoadId(namespace)}`
      ),
    };
  },
});
