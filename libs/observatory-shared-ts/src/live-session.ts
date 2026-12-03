import { z } from 'zod';

export const LIVE_HEARTBEAT_MS = 15_000;
export const LIVE_ONLINE_WINDOW_MS = 40_000;
export const LIVE_FRAME_INTERVAL_MS = 1_000;
export const LIVE_WATCH_LEASE_MS = 15_000;
export const LIVE_FRAME_MAX_CHARS = 400_000;

export const LIVE_PLACES = [
  'spaces',
  'space',
  'people-search',
  'sign-in-methods',
  'settings',
  'profile',
  'notifications',
  'observatory',
  'other',
] as const;
export const livePlaceSchema = z.enum(LIVE_PLACES);
export type LivePlace = z.infer<typeof livePlaceSchema>;

export const liveSessionIdSchema = z.uuid();

export const LIVE_ACTIVITIES = ['browsing', 'looking', 'playing'] as const;
export const liveActivitySchema = z.enum(LIVE_ACTIVITIES);
export type LiveActivity = z.infer<typeof liveActivitySchema>;

export const LIVE_KINDS = ['person', 'synthetic'] as const;
export type LiveKind = (typeof LIVE_KINDS)[number];

export const ONLINE_NOW_FILTERS = ['everyone', 'people', 'synthetic'] as const;
export const onlineNowFilterSchema = z.enum(ONLINE_NOW_FILTERS);
export type OnlineNowFilter = z.infer<typeof onlineNowFilterSchema>;

export const liveHeartbeatSchema = z.object({
  place: livePlaceSchema,
  activity: liveActivitySchema,
  game: z.string().min(1).max(64).nullable(),
});
export type LiveHeartbeat = z.infer<typeof liveHeartbeatSchema>;

export const liveFrameSchema = z.object({
  html: z.string().max(LIVE_FRAME_MAX_CHARS),
  capturedAtMs: z.number().nonnegative(),
});
export type LiveFrame = z.infer<typeof liveFrameSchema>;

export type LiveHeartbeatAnswer = { readonly watched: boolean };

export const OBSERVATORY_TOPIC = 'observatory:live';
export const OBSERVATORY_FRAME_SOURCE = 'observatory:frame';

export function placeOfRoute(path: string): LivePlace {
  const route = path.split(/[?#]/)[0] ?? '';
  if (route === '/' || route === '') return 'spaces';
  if (route.startsWith('/space/')) return 'space';
  if (route === '/search' || route.startsWith('/search/'))
    return 'people-search';
  if (route === '/more/account' || route === '/more/account/providers')
    return 'sign-in-methods';
  if (route === '/more' || route.startsWith('/more/')) return 'settings';
  if (route === '/profile' || route.startsWith('/profile/')) return 'profile';
  if (route.startsWith('/notifications')) return 'notifications';
  if (route.startsWith('/admin/')) return 'observatory';
  return 'other';
}
