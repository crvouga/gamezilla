import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { allowlistedAttributes } from '@pkgs/observability-root-shared-ts/redaction';
import type { TimeRange } from '@pkgs/observability-root-shared-ts/types';
import type { Fields } from './untrusted-fields';
import { fieldsOf, numberOf, recordsOf, textOf } from './untrusted-fields';

type ReadArgs = {
  readonly http: HttpClient;
  readonly accountId: string;
  readonly token: string;
  readonly service: string;
  readonly range: TimeRange;
  readonly signal: AbortSignal;
};

function telemetryQuery(args: Pick<ReadArgs, 'service' | 'range'>) {
  return {
    queryId: 'runtime-failure-investigation',
    view: 'events',
    timeframe: { from: args.range.startMs, to: args.range.endMs },
    limit: 100,
    parameters: {
      datasets: ['cloudflare-workers'],
      filterCombination: 'and',
      filters: [
        {
          key: '$metadata.service',
          operation: 'eq',
          type: 'string',
          value: args.service,
        },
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
    },
  };
}

export async function readCloudflareErrors(
  args: ReadArgs
): Promise<{ readonly count: number; readonly records: readonly unknown[] }> {
  const response = await args.http.fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(args.accountId)}/workers/observability/telemetry/query`,
    {
      method: 'POST',
      signal: args.signal,
      headers: {
        Authorization: `Bearer ${args.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(telemetryQuery(args)),
    }
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(
      `Cloudflare runtime errors unavailable: HTTP ${response.status}`
    );
  }
  const events = eventsOf(fieldsOf(await response.json()));
  if (events === undefined)
    throw new Error('Cloudflare runtime query returned no event result');
  return {
    count: events.count ?? events.list.length,
    records: events.list.map(nativeDiagnostic),
  };
}

function eventsOf(
  payload: Fields | undefined
):
  | { readonly count: number | undefined; readonly list: readonly Fields[] }
  | undefined {
  if (payload === undefined || !payload['success']) return undefined;
  const events = fieldsOf(fieldsOf(payload['result'])?.['events']);
  if (events === undefined) return undefined;
  return {
    count: numberOf(events['count']),
    list: recordsOf(events['events']),
  };
}

function nativeDiagnostic(event: Fields): unknown {
  const metadata = fieldsOf(event['$metadata']) ?? {};
  const workers = fieldsOf(event['$workers']) ?? {};
  return {
    eventId: textOf(metadata['id']),
    timestampMs: numberOf(event['timestamp']),
    service: textOf(metadata['service']) ?? textOf(workers['scriptName']),
    requestId: textOf(metadata['requestId']),
    build: textOf(fieldsOf(workers['scriptVersion'])?.['id']),
    eventType: textOf(workers['eventType']),
    outcome: textOf(workers['outcome']),
    diagnostic: allowlistedAttributes({
      [ATTR.EXCEPTION_MESSAGE]:
        textOf(metadata['error']) ??
        textOf(metadata['message']) ??
        textOf(workers['outcome']) ??
        'Runtime failure',
    }),
  };
}
