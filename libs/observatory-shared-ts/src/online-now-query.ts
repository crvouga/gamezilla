import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { MAX_RESULT_BYTES } from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';
import {
  LIVE_KINDS,
  liveActivitySchema,
  livePlaceSchema,
  OBSERVATORY_TOPIC,
  ONLINE_NOW_FILTERS,
  onlineNowFilterSchema,
} from './live-session';

export const ONLINE_NOW_LIMIT = 500;
export const ONLINE_NOW_REFRESH_MS = 5_000;

export const onlineNowEntrySchema = z.object({
  sessionId: z.string(),
  kind: z.enum(LIVE_KINDS),
  syntheticUserId: z.string().nullable(),
  paused: z.boolean(),
  username: z.string(),
  avatarConfig: z.string().nullable(),
  accountId: z.string(),
  place: livePlaceSchema,
  activity: liveActivitySchema,
  game: z.string().nullable(),
  heartbeatAtMs: z.number(),
});
export type OnlineNowEntry = z.infer<typeof onlineNowEntrySchema>;

export const onlineNowResultSchema = z.object({
  entries: z.array(onlineNowEntrySchema).max(ONLINE_NOW_LIMIT),
});
export type OnlineNowResult = z.infer<typeof onlineNowResultSchema>;

export const onlineNow = defineQuery({
  name: 'observatory.onlineNow',
  params: z.object({ filter: onlineNowFilterSchema }),
  sampleParams: { filter: ONLINE_NOW_FILTERS[0] },
  result: onlineNowResultSchema,
  staleAfterMs: ONLINE_NOW_REFRESH_MS,
  maxBytes: MAX_RESULT_BYTES,
  entryChannel: () => [OBSERVATORY_TOPIC],
});
