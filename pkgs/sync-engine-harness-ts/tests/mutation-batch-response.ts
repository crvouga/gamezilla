import { z } from 'zod';

const verdictSchema = z.discriminatedUnion('status', [
  z.object({ mutationId: z.string(), status: z.literal('applied') }),
  z.object({
    mutationId: z.string(),
    status: z.literal('rejected'),
    code: z.string(),
    message: z.string(),
    meta: z.record(z.string(), z.unknown()).optional(),
  }),
]);

const batchResponseSchema = z.object({
  ok: z.literal(true),
  serverTimeMs: z.number(),
  verdicts: z.array(verdictSchema),
  ackSeq: z.number(),
  topicPushSeqs: z.record(z.string(), z.string()).optional(),
});

export async function readMutationBatchResponse(response: Response) {
  return batchResponseSchema.parse(await response.json());
}
