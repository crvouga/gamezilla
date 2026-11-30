export const ROUTE_GROUPS = [
  'sync',
  'session',
  'room',
  'billing',
  'media',
  'app',
  'telemetry',
  'machine',
] as const;
export type RouteGroup = (typeof ROUTE_GROUPS)[number];

export const DEFAULT_ROUTE_GROUP: RouteGroup = 'app';

export const PEOPLE_ROUTE_GROUPS = [
  'sync',
  'session',
  'room',
  'billing',
  'media',
  'app',
] as const satisfies readonly RouteGroup[];

export const INTERACTIVE_ROUTE_GROUPS = [
  'sync',
  'session',
  'room',
  'billing',
  'app',
] as const satisfies readonly RouteGroup[];

export type RouteRule = {
  readonly prefix: string;
  readonly group: RouteGroup;
};

export const ROUTE_RULES: readonly RouteRule[] = [
  { prefix: '/api/query', group: 'sync' },
  { prefix: '/api/mutations', group: 'sync' },
  { prefix: '/api/auth', group: 'session' },
  { prefix: '/api/identity', group: 'session' },
  { prefix: '/api/pubsub', group: 'session' },
  { prefix: '/api/room', group: 'room' },
  { prefix: '/api/billing', group: 'billing' },
  { prefix: '/api/tts', group: 'media' },
  { prefix: '/api/llm', group: 'media' },
  { prefix: '/api/notifications', group: 'app' },
  { prefix: '/api/admin', group: 'app' },
  { prefix: '/api/observability', group: 'telemetry' },
  { prefix: '/api/observatory-live', group: 'telemetry' },
  { prefix: '/api/health', group: 'machine' },
  { prefix: '/api/synthetic-population-worker', group: 'machine' },
];

function segments(path: string): readonly string[] {
  return path.split('/').filter((segment) => segment !== '');
}

export function explicitRouteGroup(routePattern: string): RouteGroup | null {
  const route = segments(routePattern);
  let best: { readonly length: number; readonly group: RouteGroup } | null =
    null;
  for (const rule of ROUTE_RULES) {
    const prefix = segments(rule.prefix);
    const matches = prefix.every((segment, i) => route[i] === segment);
    if (matches && (best === null || prefix.length > best.length)) {
      best = { length: prefix.length, group: rule.group };
    }
  }
  return best?.group ?? null;
}

export function routeGroupOf(routePattern: string): RouteGroup {
  return explicitRouteGroup(routePattern) ?? DEFAULT_ROUTE_GROUP;
}
