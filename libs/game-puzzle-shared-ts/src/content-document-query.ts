import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { queryRequires } from '@libs/permissions-shared-ts/query-permission';
import { MANAGED_IMPLICIT_COLUMN_NAMES } from '@pkgs/db-schema-root-shared-ts/types';
import sql, { ident, join } from '@pkgs/sql-root-shared-ts/sql';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import {
  CONTENT_PAGE_SIZE,
  contentEditionParams,
  contentIds,
} from './content-query-scope';
import {
  puzzleContentDocuments,
  puzzleContentDrafts,
  puzzleContentPublications,
  puzzleContentRevisions,
} from './content-tables';
import { puzzleContentTopic } from './content-topic-map';

const sources = Object.entries({
  documents: puzzleContentDocuments,
  publications: puzzleContentPublications,
  drafts: puzzleContentDrafts,
  revisions: puzzleContentRevisions,
}).map(([alias, table]) => ({
  alias,
  table: table.name,
  columns: [
    ...MANAGED_IMPLICIT_COLUMN_NAMES,
    ...Object.keys(table._slice.columns),
  ],
}));

const contentColumns = join(
  sources.flatMap(({ alias, columns }) =>
    columns.map(
      (column) =>
        sql`${ident(alias)}.${ident(column)} AS ${ident(`${alias}_${column}`)}`
    )
  )
);

export const puzzleContentDocumentsById = defineQuery({
  name: 'puzzleContentDocumentsById',
  params: contentEditionParams,
  sampleParams: { ids: ['document'] },
  limit: CONTENT_PAGE_SIZE * 4,
  authorize: queryRequires(PERMISSION.puzzlesReadOwnContent),
  entryChannel: (_params, ctx) => [`user:${ctx.actorId}`, puzzleContentTopic],
  async run(ctx, { ids }) {
    const actor = ctx.env.actorId;
    const requestedIds = contentIds(ids);
    // Join already-filtered sets by their own primary keys so each row appears once.
    const rows = await ctx.db.query(sql`
      WITH documents AS (
        SELECT * FROM puzzle_content_documents WHERE owner_id = ${actor} AND id IN (${requestedIds})
      ), publications AS (
        SELECT * FROM puzzle_content_publications WHERE id IN (${requestedIds})
      ), drafts AS (
        SELECT * FROM puzzle_content_drafts WHERE owner_id = ${actor} AND id IN (
          SELECT COALESCE(working_draft_id, ${String(null)}) FROM documents
        )
      ), revisions AS (
        SELECT * FROM puzzle_content_revisions WHERE id IN (
          SELECT published_revision_id FROM documents
          UNION
          SELECT published_revision_id FROM publications
        )
      ), matching_ids AS (
        SELECT id FROM documents
        UNION SELECT id FROM publications
        UNION SELECT id FROM drafts
        UNION SELECT id FROM revisions
      ), matching_content AS (
        SELECT matching_ids.id, ${contentColumns}
        FROM matching_ids
        LEFT JOIN documents ON documents.id = matching_ids.id
        LEFT JOIN publications ON publications.id = matching_ids.id
        LEFT JOIN drafts ON drafts.id = matching_ids.id
        LEFT JOIN revisions ON revisions.id = matching_ids.id
      )
      SELECT * FROM matching_content ORDER BY id
    `);
    return Object.fromEntries(
      sources.map(({ alias, table, columns }) => [
        table,
        rows.flatMap((row) =>
          typeof row[`${alias}_id`] === 'string'
            ? [
                Object.fromEntries(
                  columns.map((column) => [column, row[`${alias}_${column}`]])
                ),
              ]
            : []
        ),
      ])
    );
  },
});
