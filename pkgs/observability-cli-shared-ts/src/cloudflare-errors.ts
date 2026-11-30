import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { allowlistedAttributes } from '@pkgs/observability-root-shared-ts/redaction';
import type { TimeRange } from '@pkgs/observability-root-shared-ts/types';
import { queryWorkersLogs, type WorkersLogsEvent } from './workers-logs';

/** Read retained runtime failures independently of application exporters. Never returns request bodies. */
export async function readCloudflareErrors(args: {
  readonly http: HttpClient;
  readonly accountId: string;
  readonly token: string;
  readonly service: string;
  readonly range: TimeRange;
  readonly signal: AbortSignal;
}): Promise<{ readonly count: number; readonly records: readonly unknown[] }> {
  const found = await queryWorkersLogs(args, {
    queryId: 'runtime-failure-investigation',
    service: args.service,
    range: args.range,
    signal: args.signal,
    filters: [
      {
        kind: 'group',
        filterCombination: 'or',
        filters: [
          { key: '$metadata.error', operation: 'exists', type: 'string' },
          {
            key: '$workers.outcome',
            operation: 'not_in',
            type: 'string',
            value: 'ok,canceled',
          },
        ],
      },
    ],
  });
  return { count: found.count, records: found.events.map(nativeDiagnostic) };
}

function nativeDiagnostic(event: WorkersLogsEvent): unknown {
  const metadata = event.$metadata;
  const workers = event.$workers;
  return {
    eventId: metadata.id,
    timestampMs: event.timestamp,
    service: metadata.service ?? workers?.scriptName,
    requestId: metadata.requestId,
    build: workers?.scriptVersion?.id,
    eventType: workers?.eventType,
    outcome: workers?.outcome,
    diagnostic: allowlistedAttributes({
      [ATTR.EXCEPTION_MESSAGE]:
        metadata.error ??
        metadata.message ??
        workers?.outcome ??
        'Runtime failure',
    }),
  };
}
