/**
 * Live checks of the trail itself: that it is current, that every record says
 * which environment it came from, that the requests which need an account
 * name that account, and that the work done after answering finishes. They
 * read the one record per request or scheduled run that the deployed Worker
 * writes to Workers Logs (`trail-record-exporter.ts` in
 * `@pkgs/observability-runtime-shared-ts`), so they prove the trail end to end
 * rather than that a token is accepted. Used by
 * `specs/runtime/request-records.feature` and `serving-people.feature`
 * (`apps/product-ts/tests/steps/traces.steps.ts`).
 */
import {
  queryWorkersLogs,
  type WorkersLogsAccess,
  type WorkersLogsEvent,
  type WorkersLogsFilter,
} from '@pkgs/observability-cli-shared-ts/workers-logs';
import { PROBE_ENVIRONMENT } from '@pkgs/observability-root-shared-ts/deployment-environment';

/** Where the deployed Worker's trail is kept, and which Worker it is. */
export type TrailAccess = WorkersLogsAccess & { readonly service: string };

export type TrailWindow = {
  readonly nowMs: number;
  readonly lookbackMs: number;
};

/** The fields of a trail record, as the Worker logs them. */
export const TRAIL_FIELD = {
  trail: 'trail',
  traceId: 'traceId',
  environment: 'environment',
  status: 'status',
  statusCode: 'statusCode',
  route: 'route',
  userId: 'userId',
} as const;

/** The trail of the scheduled run that delivers the app's after-work. */
const DRAIN = 'outbox.drain';
/** The trail of a request the Worker answered. */
const REQUEST = 'worker.fetch';
/** Routes that only answer someone the app knows. */
const SIGNED_IN_ROUTES = '/api/query,/api/mutations';

function eq(key: string, value: string | number): WorkersLogsFilter {
  return {
    key,
    operation: 'eq',
    type: typeof value === 'number' ? 'number' : 'string',
    value,
  };
}

function isTrail(name?: string): WorkersLogsFilter {
  return name === undefined
    ? { key: TRAIL_FIELD.trail, operation: 'exists', type: 'string' }
    : eq(TRAIL_FIELD.trail, name);
}

async function trail(
  access: TrailAccess,
  queryId: string,
  window: TrailWindow,
  filters: readonly WorkersLogsFilter[]
) {
  return queryWorkersLogs(access, {
    queryId,
    service: access.service,
    range: {
      startMs: window.nowMs - window.lookbackMs,
      endMs: window.nowMs,
    },
    filters,
  });
}

/** What a trail record says, read from the event Workers Logs kept. */
export function recordOf(
  event: WorkersLogsEvent
): Readonly<Record<string, unknown>> {
  return event.source ?? {};
}

/**
 * The fields one kept record carries, for a failure message: what was found
 * instead of what was expected, without the values.
 */
export function recordShape(events: readonly WorkersLogsEvent[]): string {
  const event = events[0];
  if (event === undefined) return 'no records';
  return JSON.stringify({
    top: Object.keys(event).sort(),
    source: Object.keys(recordOf(event)).sort(),
  });
}

/**
 * The fields of the Worker's newest events, whatever they are, for a failure
 * message: when no trail record is found, whether the Worker logged anything
 * and under which names.
 */
export async function trailSample(
  access: TrailAccess,
  window: TrailWindow
): Promise<string> {
  const found = await trail(access, 'trail-sample', window, []);
  const records = found.events.filter(
    (event) => recordOf(event)[TRAIL_FIELD.trail] !== undefined
  );
  return `${String(found.count)} events, newest ${recordShape(found.events)}; newest trail record ${recordShape(records)}`;
}

/** How long ago the newest record of this environment began, or null when there is none. */
export async function newestTrailAgeMs(
  access: TrailAccess,
  input: { readonly environment: string; readonly name?: string } & TrailWindow
): Promise<number | null> {
  const found = await trail(access, 'trail-newest', input, [
    isTrail(input.name),
    eq(TRAIL_FIELD.environment, input.environment),
  ]);
  const newest = Math.max(0, ...found.events.map((event) => event.timestamp));
  return newest === 0 ? null : input.nowMs - newest;
}

/** The record of one request, found by the trace id it was sent with. */
export async function findTrailRecord(
  access: TrailAccess,
  input: { readonly traceId: string } & TrailWindow
): Promise<Readonly<Record<string, unknown>> | null> {
  const found = await trail(access, 'trail-record', input, [
    isTrail(REQUEST),
    eq(TRAIL_FIELD.traceId, input.traceId),
  ]);
  const event = found.events[0];
  return event === undefined ? null : recordOf(event);
}

/**
 * Records that name an environment no deployment owns, with the service and
 * version that wrote them. A record under one would be missed by every
 * per-environment check.
 */
export async function unownedTrailRecords(
  access: TrailAccess,
  input: { readonly deployed: readonly string[] } & TrailWindow
) {
  const known = [...new Set([...input.deployed, PROBE_ENVIRONMENT])];
  const found = await trail(access, 'trail-unowned-environments', input, [
    isTrail(),
    {
      key: TRAIL_FIELD.environment,
      operation: 'not_in',
      type: 'string',
      value: known.join(','),
    },
  ]);
  return found.events.slice(0, 3).map((event) => {
    const record = recordOf(event);
    return {
      environment: record[TRAIL_FIELD.environment] ?? null,
      trail: record[TRAIL_FIELD.trail],
      traceId: record[TRAIL_FIELD.traceId],
      version: event.$workers?.scriptVersion?.id,
    };
  });
}

export type SignedInRequests = {
  /** Answered with success on a route that needs an account. */
  readonly answered: number;
  /** Of those, how many do not say whose request it was. */
  readonly nameless: number;
};

/**
 * Whether the requests that need an account say whose they were. Without it
 * the team cannot go from a person to what happened to them.
 */
export async function signedInRequests(
  access: TrailAccess,
  input: { readonly environment: string } & TrailWindow
): Promise<SignedInRequests> {
  const base: readonly WorkersLogsFilter[] = [
    isTrail(REQUEST),
    eq(TRAIL_FIELD.environment, input.environment),
    {
      key: TRAIL_FIELD.route,
      operation: 'in',
      type: 'string',
      value: SIGNED_IN_ROUTES,
    },
    eq(TRAIL_FIELD.statusCode, 200),
  ];
  const [answered, named] = await Promise.all([
    trail(access, 'trail-signed-in', input, base),
    trail(access, 'trail-signed-in-named', input, [
      ...base,
      { key: TRAIL_FIELD.userId, operation: 'exists', type: 'string' },
    ]),
  ]);
  return {
    answered: answered.count,
    nameless: Math.max(0, answered.count - named.count),
  };
}

export type BackgroundWork = {
  /** Scheduled drains of the outbox that finished in the window. */
  readonly runs: number;
  /** Of those, how many ended in an error. */
  readonly failed: number;
};

/**
 * How the scheduled outbox drain, which delivers everything the app does after
 * answering, has been ending. It runs every minute, so a window of a few
 * minutes holds a few runs; a drain failing most of the time was invisible
 * while no one used the one thing it was blocking.
 */
export async function backgroundWork(
  access: TrailAccess,
  input: { readonly environment: string } & TrailWindow
): Promise<BackgroundWork> {
  const base = [isTrail(DRAIN), eq(TRAIL_FIELD.environment, input.environment)];
  const [runs, failed] = await Promise.all([
    trail(access, 'trail-background-work', input, base),
    trail(access, 'trail-background-work-failed', input, [
      ...base,
      eq(TRAIL_FIELD.status, 'error'),
    ]),
  ]);
  return { runs: runs.count, failed: failed.count };
}
