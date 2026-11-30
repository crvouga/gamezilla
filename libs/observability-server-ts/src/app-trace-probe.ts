import { serviceName } from '@libs/product-identity-shared-ts/technical-names';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import {
  findTrailRecord,
  TRAIL_FIELD,
  type TrailAccess,
  type TrailWindow,
} from './trail-probes';

export type AppTraceProbe = {
  readonly traceId: string;
  readonly spanId: string;
};

/** Ask the real app to handle a harmless request with a known investigation id. */
export async function requestAppTrace(
  http: HttpClient,
  apiOrigin: string,
  probe: AppTraceProbe
): Promise<boolean> {
  const response = await http.fetch(
    `${apiOrigin.replace(/\/$/, '')}/api/health`,
    {
      headers: { traceparent: `00-${probe.traceId}-${probe.spanId}-01` },
    }
  );
  return response.ok;
}

/**
 * Ask the real app for something that needs its database, with a known
 * investigation id. The session route opens a connection before it decides
 * whether anyone is signed in (it answers 401 to a stranger, which is an
 * answer); `/api/health` never touches the database, so it cannot say how far
 * away the data is.
 */
export async function requestDatabaseTrace(
  http: HttpClient,
  apiOrigin: string,
  probe: AppTraceProbe
): Promise<boolean> {
  const response = await http.fetch(
    `${apiOrigin.replace(/\/$/, '')}/api/auth/session`,
    { headers: { traceparent: `00-${probe.traceId}-${probe.spanId}-01` } }
  );
  await response.body?.cancel();
  return response.status < 500;
}

/** Where the probe's record is looked for: the last few minutes of the trail. */
export type AppTraceLookup = {
  readonly probe: AppTraceProbe;
  readonly access: TrailAccess;
} & TrailWindow;

/**
 * How long the request took to reach its database (the connection and the
 * statements that pin its session), from the request's own record; null while
 * the record is not readable yet. It is the part of a request that grows with
 * the distance between the app and its data.
 */
export async function readDatabaseOpenMs(
  lookup: AppTraceLookup
): Promise<number | null> {
  const record = await findTrailRecord(lookup.access, {
    ...lookup,
    traceId: lookup.probe.traceId,
  });
  return stepMs(record?.['steps'], 'db.open') ?? null;
}

/**
 * How long a step took, from a record's `steps`. Workers Logs keeps a dotted
 * key as nested objects (`db.open` becomes `{ db: { open } }`), so the name
 * is followed one part at a time; a flat key is read as written.
 */
export function stepMs(steps: unknown, name: string): number | undefined {
  if (typeof steps !== 'object' || steps === null) return undefined;
  const flat = (steps as Record<string, unknown>)[name];
  if (typeof flat === 'number') return flat;
  let at: unknown = steps;
  for (const part of name.split('.')) {
    if (typeof at !== 'object' || at === null) return undefined;
    at = (at as Record<string, unknown>)[part];
  }
  return typeof at === 'number' ? at : undefined;
}

/** An accepted write or a working query token is insufficient evidence: the probe's own record must be found. */
export async function appTraceIsReadable(
  lookup: AppTraceLookup
): Promise<boolean> {
  const record = await findTrailRecord(lookup.access, {
    ...lookup,
    traceId: lookup.probe.traceId,
  });
  return (
    record !== null &&
    record['service'] === serviceName('server') &&
    record[TRAIL_FIELD.statusCode] === 200
  );
}
