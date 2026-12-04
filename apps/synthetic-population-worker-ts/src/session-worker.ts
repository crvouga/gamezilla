import { applicationEventSchema } from '@libs/synthetic-population-shared-ts/application-events';
import { checkpointSchema } from '@libs/synthetic-population-shared-ts/config';
import { inspectionSchema } from '@libs/synthetic-population-shared-ts/inspection';
import type { IsolatedWorker } from '@pkgs/os-server-ts/wall-isolated-worker';
import { z } from 'zod';
import type { SessionInput, SessionOutput } from './session-messages';

const sessionOutputSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('sign-in-link-requested') }),
  z.object({ type: z.literal('authenticated'), token: z.string() }),
  z.object({
    type: z.literal('checkpoint'),
    checkpoint: checkpointSchema,
    action: z.string().nullable(),
    error: z.string().nullable(),
  }),
  z.object({ type: z.literal('event'), event: applicationEventSchema }),
  z.object({
    type: z.literal('inspection'),
    snapshot: inspectionSchema,
    requestedAt: z.string(),
  }),
  z.object({ type: z.literal('command-completed'), operationId: z.string() }),
  z.object({ type: z.literal('closed') }),
]);

export type SessionWorker = {
  post(value: SessionInput): void;
  subscribe(listener: (value: SessionOutput) => void): () => void;
  onError(listener: (message: string) => void): () => void;
  terminate(): void | Promise<void>;
};

export function typedSessionWorker(worker: IsolatedWorker): SessionWorker {
  return {
    post: (value) => worker.post(value),
    subscribe: (listener) =>
      worker.subscribe((value) => listener(sessionOutputSchema.parse(value))),
    onError: (listener) => worker.onError(listener),
    terminate: () => worker.terminate(),
  };
}
