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
export const OBSERVATORY_EVENT_PROTOCOL = 1;

export const LIVE_PRESENCE_CHANGED = 'live-presence-changed';
export const LIVE_FRAME_CHANGED = 'live-frame';

type RouteRule = {
  readonly exact?: readonly string[];
  readonly prefix?: readonly string[];
  readonly place: LivePlace;
};

// Order matters: the first matching rule wins, so the narrower
// '/more/account' rules must precede the broader '/more/' settings rule.
const ROUTE_RULES: readonly RouteRule[] = [
  { exact: ['/', ''], place: 'spaces' },
  { prefix: ['/space/'], place: 'space' },
  { exact: ['/search'], prefix: ['/search/'], place: 'people-search' },
  {
    exact: ['/more/account', '/more/account/providers'],
    place: 'sign-in-methods',
  },
  { exact: ['/more'], prefix: ['/more/'], place: 'settings' },
  { exact: ['/profile'], prefix: ['/profile/'], place: 'profile' },
  { prefix: ['/notifications'], place: 'notifications' },
  { prefix: ['/admin/'], place: 'observatory' },
];

function routeMatches(route: string, rule: RouteRule): boolean {
  return (
    (rule.exact ?? []).includes(route) ||
    (rule.prefix ?? []).some((prefix) => route.startsWith(prefix))
  );
}

export function placeOfRoute(path: string): LivePlace {
  const route = path.split(/[?#]/)[0] ?? '';
  return (
    ROUTE_RULES.find((rule) => routeMatches(route, rule))?.place ?? 'other'
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function liveNotice(
  data: unknown
): { type: string; sessionId: string | null } | null {
  if (!isRecord(data)) return null;
  const { type, sessionId } = data;
  return typeof type === 'string'
    ? { type, sessionId: typeof sessionId === 'string' ? sessionId : null }
    : null;
}
