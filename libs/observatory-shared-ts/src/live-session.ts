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

interface RouteRule {
  readonly place: LivePlace;
  readonly exact: readonly string[];
  readonly prefixes: readonly string[];
}

// Evaluated in order; the first rule that matches decides the place.
const ROUTE_RULES: readonly RouteRule[] = [
  { place: 'spaces', exact: ['/', ''], prefixes: [] },
  { place: 'space', exact: [], prefixes: ['/space/'] },
  { place: 'people-search', exact: ['/search'], prefixes: ['/search/'] },
  {
    place: 'sign-in-methods',
    exact: ['/more/account', '/more/account/providers'],
    prefixes: [],
  },
  { place: 'settings', exact: ['/more'], prefixes: ['/more/'] },
  { place: 'profile', exact: ['/profile'], prefixes: ['/profile/'] },
  { place: 'notifications', exact: [], prefixes: ['/notifications'] },
  { place: 'observatory', exact: [], prefixes: ['/admin/'] },
];

function routeMatchesRule(route: string, rule: RouteRule): boolean {
  return (
    rule.exact.includes(route) ||
    rule.prefixes.some((prefix) => route.startsWith(prefix))
  );
}

export function placeOfRoute(path: string): LivePlace {
  const route = path.split(/[?#]/)[0] ?? '';
  const rule = ROUTE_RULES.find((candidate) =>
    routeMatchesRule(route, candidate)
  );
  return rule?.place ?? 'other';
}
