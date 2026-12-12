import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { deliverTelemetry, TelemetryBatchRefused } from './telemetry-delivery';

export const OUTBOX_COALESCE_MS = 1000;
export const OUTBOX_SLICE_BATCHES = 16;
export const OUTBOX_SLICE_GAP_MS = 250;
export const OUTBOX_MAX_BATCHES = 1000;
const RETRY_MS = 5000;
const EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;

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
  private listed: Promise<void> | undefined;
  private readonly queue: string[] = [];
  private readonly queued = new Set<string>();
  private retry: unknown;
  private scheduled: unknown;
  private stopped = false;
  private readonly resumeAfterRetry: () => void;
  private readonly runScheduled: () => void;

  constructor(private readonly options: Options) {
    this.http = { fetch: (input, init) => this.enqueue(input, init) };
    this.resumeAfterRetry = () => {
      this.retry = undefined;
      this.drainSlice();
    };
    this.runScheduled = () => {
      this.scheduled = undefined;
      this.drainSlice();
    };
  }

  start(): void {
    this.schedule(OUTBOX_COALESCE_MS);
  }

  stop(): void {
    this.stopped = true;
    this.options.timers.clearTimeout(this.retry);
    this.options.timers.clearTimeout(this.scheduled);
    this.retry = undefined;
    this.scheduled = undefined;
  }

  flush(): Promise<void> {
    return this.run(Number.POSITIVE_INFINITY);
  }

  idle(): Promise<void> {
    return (this.pending ?? Promise.resolve()).catch(() => undefined);
  }

  queuedCount(): number {
    return this.queue.length;
  }

  private drainSlice(): void {
    void this.run(OUTBOX_SLICE_BATCHES).catch(() => undefined);
  }

  private schedule(delayMs: number): void {
    if (this.stopped || this.scheduled !== undefined) return;
    if (this.pending !== undefined || this.retry !== undefined) return;
    this.scheduled = this.options.timers.setTimeout(this.runScheduled, delayMs);
  }

  private run(limit: number): Promise<void> {
    if (this.pending !== undefined) return this.pending;
    if (this.stopped) return Promise.resolve();
    this.options.timers.clearTimeout(this.retry);
    this.retry = undefined;
    const work = this.drain(limit);
    this.pending = work;
    void work.then(
      () => this.settle(OUTBOX_SLICE_GAP_MS),
      () => {
        this.settle(undefined);
        this.scheduleRetry();
      }
    );
    return work;
  }

  private settle(nextDelayMs: number | undefined): void {
    this.pending = undefined;
    if (nextDelayMs !== undefined && this.queue.length > 0)
      this.schedule(nextDelayMs);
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
    this.remember(key);
    await this.dropOverflow();
    this.schedule(OUTBOX_COALESCE_MS);
    return Response.json({});
  }

  private remember(key: string): void {
    if (this.queued.has(key)) return;
    this.queued.add(key);
    this.queue.push(key);
  }

  private forget(key: string): void {
    if (this.queue[0] === key) this.queue.shift();
    else {
      const at = this.queue.indexOf(key);
      if (at >= 0) this.queue.splice(at, 1);
    }
    this.queued.delete(key);
  }

  private async dropOverflow(): Promise<void> {
    const excess = this.queue.length - OUTBOX_MAX_BATCHES;
    if (excess <= 0) return;
    const dropped = this.queue.slice(0, excess);
    for (const key of dropped) this.forget(key);
    await this.options.store.deleteMany(dropped);
  }

  private signalFor(url: string): Signal | undefined {
    for (const signal of ['traces', 'logs'] as const) {
      if (url === this.options.endpoints[signal]) return signal;
    }
    return undefined;
  }

  private listOnce(): Promise<void> {
    this.listed ??= this.options.store.listKeys().then(
      (keys) => {
        const later = this.queue.splice(0);
        this.queued.clear();
        for (const key of [...keys, ...later]) this.remember(key);
      },
      (error: unknown) => {
        this.listed = undefined;
        throw error;
      }
    );
    return this.listed;
  }

  private async drain(limit: number): Promise<void> {
    await this.listOnce();
    await this.dropOverflow();
    for (let delivered = 0; delivered < limit; delivered++) {
      const key = this.queue[0];
      if (this.stopped || key === undefined) return;
      await this.deliver(key);
      this.forget(key);
    }
  }

  private async deliver(key: string): Promise<void> {
    const stored = await this.options.store.get(key);
    if (stored === null) return;
    const batch = parseBatch(await new Response(stored.body).text());
    if (
      batch === undefined ||
      this.options.clock.now() - batch.recordedAtMs >= EXPIRY_MS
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
    this.options.timers.clearTimeout(this.scheduled);
    this.scheduled = undefined;
    this.retry = this.options.timers.setTimeout(
      this.resumeAfterRetry,
      RETRY_MS
    );
  }
}

function parseBatch(text: string): Batch | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return isBatch(value) ? value : undefined;
  } catch {
    return undefined;
  }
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
