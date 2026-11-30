import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type {
  WorkersLogsEvent,
  WorkersLogsFilter,
} from '@pkgs/observability-cli-shared-ts/workers-logs';

export type SeenQuery = {
  readonly queryId: string;
  readonly timeframe: { readonly from: number; readonly to: number };
  readonly filters: readonly WorkersLogsFilter[];
};

/** Workers Logs, answering each query from what it was asked. */
export function workersLogs(
  answer: (query: SeenQuery) => {
    readonly status?: number;
    readonly events?: readonly WorkersLogsEvent[];
    readonly count?: number;
  }
): HttpClient & { readonly queries: SeenQuery[] } {
  const queries: SeenQuery[] = [];
  return {
    queries,
    async fetch(_input, init) {
      const body = JSON.parse(String(init?.body)) as {
        queryId: string;
        timeframe: SeenQuery['timeframe'];
        parameters: { filters: WorkersLogsFilter[] };
      };
      const query = {
        queryId: body.queryId,
        timeframe: body.timeframe,
        filters: body.parameters.filters,
      };
      queries.push(query);
      const { status = 200, events = [], count } = answer(query);
      if (status !== 200) return new Response('denied', { status });
      return Response.json({
        success: true,
        result: { events: { count: count ?? events.length, events } },
      });
    },
  };
}

/** A trail record as Workers Logs keeps it. */
export function trailEvent(
  timestamp: number,
  source: Readonly<Record<string, unknown>>
): WorkersLogsEvent {
  return {
    timestamp,
    $metadata: { id: `event-${String(timestamp)}`, service: 'worker' },
    $workers: { scriptVersion: { id: 'build123' } },
    source,
  };
}

/** Whether a query holds a condition on this key with this value. */
export function asks(
  query: SeenQuery,
  key: string,
  value?: string | number
): boolean {
  return query.filters.some(
    (filter) =>
      'key' in filter &&
      filter.key === key &&
      (value === undefined || filter.value === value)
  );
}
