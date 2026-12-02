import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { PROBE_ENVIRONMENT } from '@pkgs/observability-root-shared-ts/deployment-environment';
import { readEnvironmentSpanSources } from './app-trace-probe';
import { isOptional, isRecord, isString } from './json-shape';

export type TrailAccess = {
  readonly tempoUrl: string;
  readonly tempoUser: string;
  readonly tempoToken: string;
};

export type TrailWindow = {
  readonly nowMs: number;
  readonly lookbackMs: number;
};

const SEARCH_LIMIT = 50;

const SIGNED_IN_ROUTES = '/api/(query|mutations)';

function authorization(access: TrailAccess): string {
  return `Basic ${btoa(`${access.tempoUser}:${access.tempoToken}`)}`;
}

function bounds(window: TrailWindow): string {
  const end = Math.ceil(window.nowMs / 1000);
  const start = Math.floor((window.nowMs - window.lookbackMs) / 1000);
  return `start=${String(start)}&end=${String(end)}`;
}

async function getJson(
  http: HttpClient,
  access: TrailAccess,
  path: string
): Promise<unknown> {
  const response = await http.fetch(
    `${access.tempoUrl.replace(/\/$/, '')}${path}`,
    { headers: { Authorization: authorization(access) } }
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(
      `Tempo answered ${String(response.status)} for ${path.split('?')[0]}`
    );
  }
  return response.json();
}

type SearchTrace = {
  readonly startTimeUnixNano?: string;
  readonly traceID?: string;
  readonly rootServiceName?: string;
  readonly rootTraceName?: string;
};

function isSearchTrace(value: unknown): value is SearchTrace {
  return (
    isRecord(value) &&
    isOptional(value['startTimeUnixNano'], isString) &&
    isOptional(value['traceID'], isString) &&
    isOptional(value['rootServiceName'], isString) &&
    isOptional(value['rootTraceName'], isString)
  );
}

/** The traces of a Tempo search answer; anything that is not a trace is ignored. */
function tracesIn(body: unknown): readonly SearchTrace[] {
  if (!isRecord(body) || !Array.isArray(body['traces'])) return [];
  return body['traces'].filter(isSearchTrace);
}

async function search(
  http: HttpClient,
  access: TrailAccess,
  find: { readonly query: string; readonly window: TrailWindow }
): Promise<readonly SearchTrace[]> {
  const body = await getJson(
    http,
    access,
    `/api/search?q=${encodeURIComponent(find.query)}&${bounds(find.window)}&limit=${String(SEARCH_LIMIT)}`
  );
  return tracesIn(body);
}

export async function newestTrailAgeMs(
  http: HttpClient,
  access: TrailAccess,
  input: { readonly environment: string } & TrailWindow
): Promise<number | null> {
  const traces = await search(http, access, {
    query: `{ name = "outbox.drain" && resource.deployment.environment.name = ${JSON.stringify(input.environment)} }`,
    window: input,
  });
  const starts = traces
    .map((trace) => Number(trace.startTimeUnixNano ?? 0) / 1_000_000)
    .filter((ms) => ms > 0);
  return starts.length === 0 ? null : input.nowMs - Math.max(...starts);
}

export async function trailEnvironments(
  http: HttpClient,
  access: TrailAccess,
  window: TrailWindow
): Promise<readonly string[]> {
  const body = await getJson(
    http,
    access,
    `/api/v2/search/tag/${encodeURIComponent('resource.deployment.environment.name')}/values?${bounds(window)}`
  );
  const tagValues =
    isRecord(body) && Array.isArray(body['tagValues']) ? body['tagValues'] : [];
  return tagValues
    .map((entry: unknown) => (isRecord(entry) ? entry['value'] : undefined))
    .filter((value): value is string => typeof value === 'string');
}

export async function trailEnvironmentSources(
  http: HttpClient,
  access: TrailAccess,
  input: { readonly environment: string } & TrailWindow
) {
  const traces = await search(http, access, {
    query: `{ resource.deployment.environment.name = ${JSON.stringify(input.environment)} }`,
    window: input,
  });
  const found = await Promise.all(
    traces.slice(0, 3).map(async (trace) => {
      if (trace.traceID === undefined) return [];
      return readEnvironmentSpanSources(http, {
        ...access,
        nowMs: input.nowMs,
        environment: input.environment,
        traceId: trace.traceID,
      });
    })
  );
  return found.flat();
}

export function unknownEnvironments(
  found: readonly string[],
  deployed: readonly string[]
): readonly string[] {
  const known = new Set([...deployed, PROBE_ENVIRONMENT]);
  return found.filter((name) => !known.has(name)).sort();
}

export type SignedInRequests = {
  readonly answered: number;
  readonly nameless: number;
};

export async function signedInRequests(
  http: HttpClient,
  access: TrailAccess,
  input: { readonly environment: string } & TrailWindow
): Promise<SignedInRequests> {
  const base = `name = "http.server.request" && resource.deployment.environment.name = ${JSON.stringify(input.environment)} && span.http.route =~ ${JSON.stringify(SIGNED_IN_ROUTES)} && span.http.response.status_code = 200`;
  const [answered, named] = await Promise.all([
    search(http, access, { query: `{ ${base} }`, window: input }),
    search(http, access, {
      query: `{ ${base} && span.user.id != nil }`,
      window: input,
    }),
  ]);
  return {
    answered: answered.length,
    nameless: Math.max(0, answered.length - named.length),
  };
}

export type BackgroundWork = {
  readonly runs: number;
  readonly failed: number;
};

export async function backgroundWork(
  http: HttpClient,
  access: TrailAccess,
  input: { readonly environment: string } & TrailWindow
): Promise<BackgroundWork> {
  const base = `name = "outbox.drain" && resource.deployment.environment.name = ${JSON.stringify(input.environment)}`;
  const [runs, failed] = await Promise.all([
    search(http, access, { query: `{ ${base} }`, window: input }),
    search(http, access, {
      query: `{ ${base} && status = error }`,
      window: input,
    }),
  ]);
  return { runs: runs.length, failed: failed.length };
}
