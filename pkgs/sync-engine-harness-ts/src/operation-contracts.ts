import type { BlobRef } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import { blobField } from '@pkgs/sync-engine-results-shared-ts/blob-ref';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { z } from 'zod';

export const PROVIDER_SOURCE = 'external:provider';

const planSummary = z.object({
  planId: z.string(),
  version: z.number().int().min(0),
});

export const subscriptionSummary = defineQuery({
  name: 'subscriptionSummary',
  result: planSummary,
  retention: 'essential',
  staleAfterMs: 60_000,
  sources: [PROVIDER_SOURCE],
  entryChannel: (_params, ctx) => [`user:${ctx.actorId}` as never],
});

export const changePlan = defineMutation({
  name: 'changePlan',
  execution: 'server',
  args: z.object({ planId: z.string().min(1) }),
  result: planSummary,
  requiresOnline: true,
  serializeBy: () => 'subscription',
});

export const startCheckout = defineMutation({
  name: 'startCheckout',
  execution: 'server',
  args: z.object({ planId: z.string().min(1) }),
  result: z.object({ sessionId: z.string() }),
  action: { kind: 'open_url', lifetimeMs: 15 * 60_000 },
});

export const provisionWorkspace = defineMutation({
  name: 'provisionWorkspace',
  execution: 'server',
  args: z.object({}),
  result: z.object({ customerId: z.string(), subscriptionId: z.string() }),
  serializeBy: () => 'subscription',
});

export const IMPORT_MAX_BYTES = 2_000_000;

export const importFile = defineMutation({
  name: 'importFile',
  execution: 'server',
  args: z.object({
    label: z.string().min(1),
    file: z
      .custom<BlobRef>()
      .superRefine(
        blobField({ maxBytes: IMPORT_MAX_BYTES, contentTypes: ['text/csv'] })
      ),
  }),
  result: z.object({ bytes: z.number().int(), sha256: z.string() }),
  expiresAfterMs: 3 * 24 * 60 * 60 * 1000,
});

export const scanFile = defineMutation({
  name: 'scanFile',
  execution: 'server',
  args: z.object({
    file: z
      .custom<BlobRef>()
      .superRefine(
        blobField({ maxBytes: 64_000_000, contentTypes: ['text/csv'] })
      ),
    sliceBytes: z.number().int().min(1),
  }),
  result: z.object({ bytes: z.number().int(), lines: z.number().int() }),
  expiresAfterMs: 3 * 24 * 60 * 60 * 1000,
});

export const operationMutations = [
  changePlan,
  startCheckout,
  provisionWorkspace,
  importFile,
  scanFile,
];
export const operationQueries = [subscriptionSummary];
