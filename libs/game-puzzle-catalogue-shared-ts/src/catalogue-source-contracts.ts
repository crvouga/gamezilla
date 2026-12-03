import type { BlobRef } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import { blobField } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { SYNC_ENGINE_OPERATIONS } from '@pkgs/sync-engine-shared-ts/tables';
import { z } from 'zod';
import {
  CATALOGUE_SOURCE_CONTENT_TYPE,
  CATALOGUE_SOURCE_MAX_BYTES,
  catalogueSourceKeySchema,
  savedCatalogueSourceSchema,
} from './catalogue-load';

export const CATALOGUE_SOURCE_STALE_MS = 5 * 60 * 1000;

export const catalogueSource = defineQuery({
  name: 'puzzleCatalogueSource',
  params: z.object({ key: catalogueSourceKeySchema }),
  sampleParams: { key: 'sample' },
  result: savedCatalogueSourceSchema.nullable(),
  staleAfterMs: CATALOGUE_SOURCE_STALE_MS,
  sources: [SYNC_ENGINE_OPERATIONS],
  entryChannel: (_params, ctx) => [`user:${ctx.actorId}`],
});

export const uploadCatalogueSource = defineMutation({
  name: 'uploadCatalogueSource',
  execution: 'server',
  args: z.object({
    key: catalogueSourceKeySchema,
    filename: z.string().min(1).max(255),
    file: z.custom<BlobRef>().superRefine(
      blobField({
        maxBytes: CATALOGUE_SOURCE_MAX_BYTES,
        contentTypes: [CATALOGUE_SOURCE_CONTENT_TYPE],
      })
    ),
  }),
  result: savedCatalogueSourceSchema,
  requiresOnline: true,
  serializeBy: ({ key }) => `catalogue-source:${key}`,
});
