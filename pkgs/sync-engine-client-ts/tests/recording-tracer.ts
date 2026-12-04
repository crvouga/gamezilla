import type { Context, Span, SpanOptions, Tracer } from '@opentelemetry/api';
import { RecordingSpan } from './recording-span';

export class RecordingTracer implements Tracer {
  readonly events: string[];

  constructor(events: string[]) {
    this.events = events;
  }

  startSpan(): Span {
    throw new Error('merge tracing starts spans only through startActiveSpan');
  }

  startActiveSpan<Result>(
    name: string,
    callback: (span: Span) => Result
  ): Result;
  startActiveSpan<Result>(
    name: string,
    options: SpanOptions,
    callback: (span: Span) => Result
  ): Result;
  startActiveSpan<Result>(
    name: string,
    options: SpanOptions,
    context: Context,
    callback: (span: Span) => Result
  ): Result;
  startActiveSpan<Result>(name: string, ...args: readonly unknown[]): Result {
    const callback = args.at(-1);
    if (!isSpanCallback<Result>(callback)) {
      throw new Error('startActiveSpan requires a callback');
    }
    this.events.push(`start:${name}`);
    return callback(new RecordingSpan(name, this.events));
  }
}

function isSpanCallback<Result>(
  value: unknown
): value is (span: Span) => Result {
  return typeof value === 'function';
}
