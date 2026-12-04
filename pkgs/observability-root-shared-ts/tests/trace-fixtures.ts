import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { NdjsonTraceStore } from '@pkgs/observability-root-shared-ts/ndjson';

export type FixtureSpan = {
  readonly atMs: number;
  readonly attributes?: Readonly<Record<string, string | number>>;
  readonly durationMs?: number;
  readonly events?: readonly {
    readonly attributes?: Readonly<Record<string, string>>;
    readonly name: string;
  }[];
  readonly name: string;
  readonly parent?: string;
  readonly spanId?: string;
  readonly status?: 'error' | 'ok';
  readonly statusMessage?: string;
  readonly trace: number;
};

export function traceIdOf(trace: number): string {
  return trace.toString(16).padStart(32, '0');
}

function generatedSpanIds(): () => string {
  let counter = 0;
  return () => {
    counter += 1;
    return counter.toString(16).padStart(16, '0');
  };
}

function line(span: FixtureSpan, generatedSpanId: string): string {
  return JSON.stringify({
    timestamp: new Date(span.atMs).toISOString(),
    traceId: traceIdOf(span.trace),
    spanId: span.spanId ?? generatedSpanId,
    ...(span.parent === undefined ? {} : { parentSpanId: span.parent }),
    name: span.name,
    durationMs: span.durationMs ?? 5,
    status: span.status ?? 'ok',
    ...(span.statusMessage === undefined
      ? {}
      : { statusMessage: span.statusMessage }),
    attributes: span.attributes ?? {},
    events: (span.events ?? []).map((event) => ({
      name: event.name,
      timestamp: new Date(span.atMs).toISOString(),
      attributes: event.attributes ?? {},
    })),
  });
}

export function objectStoreOf(text: string): ObjectStore {
  const bytes = new TextEncoder().encode(text);
  return {
    async get() {
      return {
        body: new Blob([bytes]).stream(),
        contentType: 'application/x-ndjson',
        size: bytes.byteLength,
      };
    },
    async put() {},
    async head() {
      return true;
    },
    async delete() {},
    async deleteMany() {},
    async getUri() {
      return null;
    },
    async listKeys() {
      return ['spans.ndjson'];
    },
    withPrefix() {
      return this;
    },
  };
}

export function storeOf(spans: readonly FixtureSpan[]): NdjsonTraceStore {
  const nextSpanId = generatedSpanIds();
  return new NdjsonTraceStore(
    objectStoreOf(spans.map((span) => line(span, nextSpanId())).join('\n')),
    'fixture'
  );
}
