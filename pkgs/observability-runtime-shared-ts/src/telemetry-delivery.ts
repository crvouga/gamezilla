import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';

export class TelemetryBatchRefused extends Error {
  override readonly name = 'TelemetryBatchRefused';
}

const REFUSED_BATCH_STATUSES = new Set([413, 422]);

export async function deliverTelemetry(args: {
  readonly http: HttpClient;
  readonly timers: Timers;
  readonly url: string;
  readonly body: string;
}): Promise<void> {
  const abort = new AbortController();
  let timer: unknown;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = args.timers.setTimeout(() => {
      abort.abort();
      reject(new Error('Telemetry delivery timed out'));
    }, 5000);
  });
  try {
    await Promise.race([requestAcknowledgement(args, abort.signal), deadline]);
  } finally {
    args.timers.clearTimeout(timer);
  }
}

async function requestAcknowledgement(
  args: {
    readonly http: HttpClient;
    readonly url: string;
    readonly body: string;
  },
  signal: AbortSignal
): Promise<void> {
  const response = await args.http.fetch(args.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: args.body,
    signal,
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (REFUSED_BATCH_STATUSES.has(response.status))
      throw new TelemetryBatchRefused(
        `Telemetry batch refused (${response.status})`
      );
    throw new Error('Telemetry delivery rejected');
  }
  const text = await response.text();
  if (text.length === 0) return;
  assertRecordsAccepted(text);
}

function assertRecordsAccepted(text: string): void {
  const ack: unknown = JSON.parse(text);
  if (ack === null) throw new Error('Telemetry acknowledgement is malformed');
  if (!isRecord(ack) || !('partialSuccess' in ack)) return;
  const { partialSuccess } = ack;
  if (!isRecord(partialSuccess)) return;
  for (const [name, value] of Object.entries(partialSuccess)) {
    if (name.startsWith('rejected') && Number(value) !== 0)
      throw new Error('Telemetry records rejected');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
