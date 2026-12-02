import type { QueryResponse } from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';

const queryRow = z.record(z.string(), z.unknown());

const queryResponseSchema: z.ZodType<QueryResponse> = z.union([
  z.object({
    status: z.literal('ok'),
    checkpoint: z.string(),
    hash: z.string(),
    tables: z.record(z.string(), z.array(queryRow)),
  }),
  z.object({
    status: z.literal('ok'),
    checkpoint: z.string(),
    hash: z.string(),
    result: z.object({
      value: z.unknown(),
      sources: z.array(z.string()),
      sourceAsOf: z.string().nullable(),
      period: z.string().nullable(),
    }),
  }),
  z.object({ status: z.literal('unsupported'), supportedVersion: z.number() }),
  z.object({
    status: z.literal('retry_later'),
    code: z.string(),
    retryAfterMs: z.number(),
  }),
  z.object({ status: z.literal('not_modified') }),
  z.object({ status: z.literal('denied') }),
]);

const queryBatchResponseSchema = z.object({
  responses: z.array(queryResponseSchema),
});

export async function readQueryBatchResponse(
  response: Response
): Promise<{ responses: QueryResponse[] }> {
  return queryBatchResponseSchema.parse(await response.json());
}
