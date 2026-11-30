import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { TimeRange } from '@pkgs/observability-root-shared-ts/types';

/**
 * One condition on a Workers Logs event. A Worker's own structured fields
 * (the JSON it logged) are named as they were logged; the platform's are
 * under `$metadata` and `$workers`.
 */
export type WorkersLogsCondition = {
  readonly key: string;
  readonly operation: 'eq' | 'neq' | 'in' | 'not_in' | 'exists' | 'gt' | 'lt';
  readonly type: 'string' | 'number' | 'boolean';
  readonly value?: string | number | boolean;
};

export type WorkersLogsFilter =
  | WorkersLogsCondition
  | {
      readonly kind: 'group';
      readonly filterCombination: 'and' | 'or';
      readonly filters: readonly WorkersLogsFilter[];
    };

/** An event as Workers Logs keeps it: what the Worker logged is `source`. */
export type WorkersLogsEvent = {
  readonly timestamp: number;
  readonly $metadata: {
    readonly id: string;
    readonly service?: string;
    readonly requestId?: string;
    readonly error?: string;
    readonly message?: string;
  };
  readonly $workers?: {
    readonly outcome?: string;
    readonly scriptName?: string;
    readonly scriptVersion?: { readonly id?: string };
    readonly eventType?: string;
  };
  readonly source?: Readonly<Record<string, unknown>>;
};

export type WorkersLogsAccess = {
  readonly http: HttpClient;
  readonly accountId: string;
  readonly token: string;
};

/** The most events one query returns; `count` still counts every match. */
export const WORKERS_LOGS_EVENT_LIMIT = 100;

/**
 * The events of one Worker that match every filter, newest first, and how
 * many matched in all. Denied or failed access throws: it is never read as
 * "nothing happened".
 */
export async function queryWorkersLogs(
  access: WorkersLogsAccess,
  query: {
    readonly queryId: string;
    readonly service: string;
    readonly range: TimeRange;
    readonly filters: readonly WorkersLogsFilter[];
    readonly signal?: AbortSignal;
  }
): Promise<{
  readonly count: number;
  readonly events: readonly WorkersLogsEvent[];
}> {
  const response = await access.http.fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(access.accountId)}/workers/observability/telemetry/query`,
    {
      method: 'POST',
      ...(query.signal === undefined ? {} : { signal: query.signal }),
      headers: {
        Authorization: `Bearer ${access.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        queryId: query.queryId,
        view: 'events',
        timeframe: { from: query.range.startMs, to: query.range.endMs },
        limit: WORKERS_LOGS_EVENT_LIMIT,
        parameters: {
          datasets: ['cloudflare-workers'],
          filterCombination: 'and',
          filters: [
            {
              key: '$metadata.service',
              operation: 'eq',
              type: 'string',
              value: query.service,
            },
            ...query.filters,
          ],
        },
      }),
    }
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Workers Logs unavailable: HTTP ${response.status}`);
  }
  const result = (await response.json()) as {
    success: boolean;
    result?: { events?: { count?: number; events?: WorkersLogsEvent[] } };
  };
  if (!result.success || result.result?.events === undefined)
    throw new Error('Workers Logs query returned no event result');
  const events = result.result.events.events ?? [];
  return { count: result.result.events.count ?? events.length, events };
}
