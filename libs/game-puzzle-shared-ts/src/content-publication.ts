import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { defineOutboxConsumer } from '@pkgs/outbox-shared-ts/define-consumer';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type {
  MutationCtx,
  MutationDb,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  ContentDocument,
  ContentDocumentRow,
  ContentPublication,
} from './content-types';

export async function writeContentPublication(
  tx: MutationDb,
  publication: ContentPublication,
  syntheticAt: string | null
): Promise<void> {
  await tx.run(sql`
    INSERT INTO puzzle_content_publications
      (id, owner_id, game_id, kind, published_revision_id, publication_count, status, published_at, synthetic_at)
    VALUES (${publication.id}, ${publication.owner_id}, ${publication.game_id}, ${publication.kind},
      ${publication.published_revision_id}, ${publication.publication_count}, ${publication.status},
      ${publication.published_at}, ${syntheticAt})
    ON CONFLICT (id) DO UPDATE SET
      published_revision_id = excluded.published_revision_id,
      publication_count = excluded.publication_count, status = excluded.status,
      published_at = excluded.published_at, synthetic_at = excluded.synthetic_at,
      deleted_at = NULL
  `);
}

export function contentDocuments(
  documents: readonly ContentDocumentRow[],
  publications: readonly ContentPublication[]
): readonly ContentDocument[] {
  const heads = new Map(publications.map((head) => [head.id, head]));
  const own = new Map<string, ContentDocument>(
    documents.map((document) => [
      document.id,
      {
        ...document,
        published_at: heads.get(document.id)?.published_at ?? null,
      },
    ])
  );
  for (const publication of publications)
    if (!own.has(publication.id))
      own.set(publication.id, { ...publication, working_draft_id: null });
  return [...own.values()];
}

export const SYNTHETIC_PUBLICATION_LIFETIME_MS = 60 * 60 * 1000;

export const syntheticPublicationExpiry = createMessageNamespace(
  'puzzle-content',
  'outbox'
)(
  'synthetic-publication-expiry',
  (value): value is { readonly documentId: string } =>
    isPlainRecord(value) &&
    typeof value['documentId'] === 'string' &&
    value['documentId'].length > 0
);

export function syntheticPublicationAt(
  env: Pick<MutationEnv, 'synthetic' | 'serverNow'>
): string | null {
  if (env.synthetic !== true || env.serverNow === undefined) return null;
  return env.serverNow().toISOString();
}

export async function scheduleSyntheticPublicationExpiry(
  ctx: Pick<MutationCtx, 'tx' | 'env'>,
  documentId: string,
  syntheticAt: string
): Promise<void> {
  const id = `puzzle-content.synthetic-publication-expiry:${JSON.stringify([documentId, syntheticAt])}`;
  await new Outbox({ tx: ctx.tx, env: ctx.env }).send({
    id,
    message: syntheticPublicationExpiry({ documentId }),
    availableAt: new Date(
      Date.parse(syntheticAt) + SYNTHETIC_PUBLICATION_LIFETIME_MS
    ),
  });
}

export async function withdrawExpiredSyntheticPublication(
  tx: SqlTx,
  documentId: string,
  nowMs: number
): Promise<readonly string[]> {
  const cutoff = new Date(nowMs - SYNTHETIC_PUBLICATION_LIFETIME_MS);
  const expired = await tx.query(sql<{ owner_id: string | null }>`
    SELECT owner_id FROM puzzle_content_publications
    WHERE id = ${documentId} AND status = ${'published'}
      AND synthetic_at IS NOT NULL AND synthetic_at <= ${cutoff.toISOString()}
      AND deleted_at IS NULL
  `);
  if (expired.length === 0) return [];
  await tx.run(sql`
    UPDATE puzzle_content_publications SET status = ${'withdrawn'}
    WHERE id = ${documentId} AND deleted_at IS NULL
  `);
  await tx.run(sql`
    UPDATE puzzle_content_documents SET status = ${'withdrawn'}
    WHERE id = ${documentId} AND status = ${'published'} AND deleted_at IS NULL
  `);
  const owner = expired[0]?.owner_id ?? null;
  return owner === null ? [] : [owner];
}

export const syntheticPublicationExpiryConsumer = defineOutboxConsumer({
  id: 'puzzle-content.synthetic-publication-expiry',
  delivery: 'background',
  on: syntheticPublicationExpiry,
  async handler(ctx, payload) {
    const notifyUserIds = await withdrawExpiredSyntheticPublication(
      ctx.tx,
      payload.documentId,
      ctx.clock.now()
    );
    return { notifyUserIds };
  },
});
