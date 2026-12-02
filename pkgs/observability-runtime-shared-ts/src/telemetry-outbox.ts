import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { deliverTelemetry, TelemetryBatchRefused } from './telemetry-delivery';

const MAX_DRAIN_PASSES = 10_000;

type Signal = 'traces' | 'logs';
type Batch = {
  readonly signal: Signal;
  readonly body: string;
  readonly recordedAtMs: number;
};
type Options = {
  readonly store: ObjectStore;
  readonly http: HttpClient;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly createId: () => string;
  readonly endpoints: Readonly<Record<Signal, string>>;
};

export class TelemetryOutbox {
  readonly http: HttpClient;
  private pending: Promise<void> | undefined;
  private retry: unknown;
  private stopped = false;
  // The retry timer's continuation is built once here. Timers call it outside
  // the stack that scheduled it, so a retry never nests inside a flush.
  private readonly resumeAfterRetry: () => void;

  constructor(private readonly options: Options) {
    this.http = { fetch: (input, init) => this.enqueue(input, init) };
    this.resumeAfterRetry = () => {
      this.retry = undefined;
      this.start();
    };
  }

  start(): void {
    void this.flush()
      .then(() => this.flush())
      .catch(() => this.scheduleRetry());
  }

  stop(): void {
    this.stopped = true;
    this.options.timers.clearTimeout(this.retry);
  }

  flush(): Promise<void> {
    if (this.pending !== undefined) return this.pending;
    if (this.stopped) return Promise.resolve();
    this.options.timers.clearTimeout(this.retry);
    this.retry = undefined;
    const work = this.drain();
    this.pending = work;
    void work.then(
      () => {
        this.pending = undefined;
      },
      () => {
        this.pending = undefined;
        this.scheduleRetry();
      }
    );
    return work;
  }

  private async enqueue(
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> {
    const request = new Request(input, init);
    const signal = this.signalFor(request.url);
    if (request.method !== 'POST' || signal === undefined)
      throw new Error('Unexpected telemetry request');
    const batch: Batch = {
      signal,
      body: await request.text(),
      recordedAtMs: this.options.clock.now(),
    };
    const key = `${this.options.clock.now()}-${this.options.createId()}.json`;
    await this.options.store.put(
      key,
      new TextEncoder().encode(JSON.stringify(batch)),
      'application/json'
    );
    this.start();
    return Response.json({});
  }

  private signalFor(url: string): Signal | undefined {
    for (const signal of ['traces', 'logs'] as const) {
      if (url === this.options.endpoints[signal]) return signal;
    }
    return undefined;
  }

  private async drain(): Promise<void> {
    for (let pass = 0; pass < MAX_DRAIN_PASSES; pass++) {
      if (this.stopped) return;
      const keys = await this.options.store.listKeys();
      if (keys.length === 0) return;
      for (const key of keys) {
        if (this.stopped) return;
        await this.deliver(key);
      }
    }
    // Leftover batches fail this flush, so the retry timer resumes the drain.
    throw new Error('Telemetry outbox drain pass limit reached');
  }

  private async deliver(key: string): Promise<void> {
    const stored = await this.options.store.get(key);
    if (stored === null) return;
    const batch = parseBatch(await new Response(stored.body).text());
    if (
      this.options.clock.now() - batch.recordedAtMs >=
      30 * 24 * 60 * 60 * 1000
    ) {
      await this.options.store.delete(key);
      return;
    }
    try {
      await deliverTelemetry({
        http: this.options.http,
        timers: this.options.timers,
        url: this.options.endpoints[batch.signal],
        body: batch.body,
      });
    } catch (error: unknown) {
      if (!(error instanceof TelemetryBatchRefused)) throw error;
    }
    await this.options.store.delete(key);
  }

  private scheduleRetry(): void {
    if (this.stopped || this.retry !== undefined) return;
    this.retry = this.options.timers.setTimeout(this.resumeAfterRetry, 5000);
  }
}

function parseBatch(text: string): Batch {
  const value: unknown = JSON.parse(text);
  if (!isBatch(value)) throw new Error('Stored telemetry batch is malformed');
  return value;
}

function isBatch(value: unknown): value is Batch {
  return (
    typeof value === 'object' &&
    value !== null &&
    'signal' in value &&
    isSignal(value.signal) &&
    'body' in value &&
    typeof value.body === 'string' &&
    'recordedAtMs' in value &&
    typeof value.recordedAtMs === 'number'
  );
}

function isSignal(value: unknown): value is Signal {
  return value === 'traces' || value === 'logs';
}
