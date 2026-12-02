import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';
import { LIVE_WATCH_LEASE_MS, liveSessionIdSchema } from './live-session';

export const WATCH_REQUEST_EXPIRY_MS = 2 * LIVE_WATCH_LEASE_MS;

export const watchLiveSession = defineMutation({
  name: 'observatory.watchLiveSession',
  execution: 'server',
  args: z.object({ sessionId: liveSessionIdSchema }),
  result: z.object({ online: z.boolean() }),
  requiresOnline: true,
  expiresAfterMs: WATCH_REQUEST_EXPIRY_MS,
});

export const OBSERVATORY_OPERATIONS = [watchLiveSession] as const;
