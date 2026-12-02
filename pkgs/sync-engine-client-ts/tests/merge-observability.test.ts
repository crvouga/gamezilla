import { afterEach, expect, test } from 'bun:test';
import {
  type Context,
  type Span,
  type SpanOptions,
  SpanStatusCode,
  type Tracer,
  trace,
} from '@opentelemetry/api';
import { withMergeSingleFlight } from '@pkgs/sync-engine-client-ts/merge';

afterEach(() => trace.disable());

function unusedMember(): never {
  throw new Error('span member is not used by this test');
}

// Records each span's lifecycle as events: start, end, and error on recorded exceptions.
function recordingSpan(name: string, events: string[]): Span {
  const span: Span = {
    spanContext: unusedMember,
    setAttribute: unusedMember,
    setAttributes: unusedMember,
    addEvent: unusedMember,
    addLink: unusedMember,
    addLinks: unusedMember,
    updateName: unusedMember,
    isRecording: () => true,
    end: () => events.push(`end:${name}`),
    recordException: () => events.push(`error:${name}`),
    setStatus: (status) => {
      expect(status.code).toBe(SpanStatusCode.ERROR);
      return span;
    },
  };
  return span;
}

function recordingTracer(events: string[]): Tracer {
  function startActiveSpan<F extends (span: Span) => unknown>(
    name: string,
    fn: F
  ): ReturnType<F>;
  function startActiveSpan<F extends (span: Span) => unknown>(
    name: string,
    options: SpanOptions,
    fn: F
  ): ReturnType<F>;
  function startActiveSpan<F extends (span: Span) => unknown>(
    name: string,
    options: SpanOptions,
    context: Context,
    fn: F
  ): ReturnType<F>;
  function startActiveSpan(name: string, ...args: readonly unknown[]): unknown {
    events.push(`start:${name}`);
    const callback = args.at(-1);
    if (typeof callback !== 'function')
      throw new TypeError('startActiveSpan needs a callback');
    return callback(recordingSpan(name, events));
  }
  return { startSpan: unusedMember, startActiveSpan };
}

test('merge traces separate waiting from execution and close on failure', async () => {
  const events: string[] = [];
  trace.setGlobalTracerProvider({
    getTracer: () => recordingTracer(events),
  });
  const db = {};
  let release: () => void = () => {};
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = withMergeSingleFlight(db, async () => {
    await blocked;
    throw new Error('failed write');
  });
  const rejected = first.catch((error: unknown) => error);
  const second = withMergeSingleFlight(db, async () => 'saved');
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  expect(
    events.filter((event) => event === 'start:sync.work.merge')
  ).toHaveLength(1);
  expect(
    events.filter((event) => event === 'end:sync.work.queue')
  ).toHaveLength(1);
  release();
  expect(await rejected).toEqual(new Error('failed write'));
  expect(await second).toBe('saved');
  expect(
    events.filter((event) => event === 'end:sync.work.queue')
  ).toHaveLength(2);
  expect(
    events.filter((event) => event === 'end:sync.work.merge')
  ).toHaveLength(2);
  expect(
    events.filter((event) => event === 'error:sync.work.merge')
  ).toHaveLength(1);
});
