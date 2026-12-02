import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { MAX_RESULT_BYTES } from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';
import {
  LIVE_FRAME_INTERVAL_MS,
  liveFrameSchema,
  liveSessionIdSchema,
  OBSERVATORY_FRAME_SOURCE,
  OBSERVATORY_TOPIC,
} from './live-session';
import { onlineNowEntrySchema } from './online-now-query';

export const liveSessionResultSchema = z.discriminatedUnion('online', [
  z.object({ online: z.literal(false) }),
  z.object({
    online: z.literal(true),
    entry: onlineNowEntrySchema,
    frame: liveFrameSchema.nullable(),
  }),
]);
export type LiveSessionResult = z.infer<typeof liveSessionResultSchema>;

export const liveSession = defineQuery({
  name: 'observatory.liveSession',
  params: z.object({ sessionId: liveSessionIdSchema }),
  sampleParams: { sessionId: '00000000-0000-4000-8000-000000000000' },
  result: liveSessionResultSchema,
  staleAfterMs: LIVE_FRAME_INTERVAL_MS,
  maxBytes: MAX_RESULT_BYTES,
  sources: [OBSERVATORY_FRAME_SOURCE],
  entryChannel: () => [OBSERVATORY_TOPIC],
});
