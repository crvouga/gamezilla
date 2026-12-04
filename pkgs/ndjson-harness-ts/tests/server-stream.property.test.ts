import { describe, expect, test } from 'bun:test';
import {
  acceptsEventStream,
  eventStreamAcceptHeader,
} from '@pkgs/ndjson-client-ts/accept-header';
import { collectIndexedNdjsonStream } from '@pkgs/ndjson-client-ts/consume-stream';
import { IndexedNdjsonStreamError } from '@pkgs/ndjson-client-ts/stream-error';
import { encodeNdjsonReadableStream } from '@pkgs/ndjson-server-ts/encode-response';
import { streamParallelIndexed } from '@pkgs/ndjson-server-ts/stream-parallel';
import { EVENT_STREAM_CONTENT_TYPE } from '@pkgs/ndjson-shared-ts/content-type';
import { NdjsonStreamDecoder } from '@pkgs/ndjson-shared-ts/decode';
import type {
  NdjsonErrorFrame,
  NdjsonFrame,
} from '@pkgs/ndjson-shared-ts/frames';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { arbJsonValue } from '@pkgs/property-shared-ts/json';
import fc from 'fast-check';
import { arbNdjsonFrame } from './ndjson-frame-arbitraries';

async function* iterate<T>(
  frames: readonly NdjsonFrame<T>[],
  failure: { readonly error: unknown } | null
): AsyncIterable<NdjsonFrame<T>> {
  for (const f of frames) yield f;
  if (failure !== null) throw failure.error;
}

async function drain(
  stream: ReadableStream<Uint8Array>
): Promise<NdjsonFrame[]> {
  const decoder = new NdjsonStreamDecoder();
  const out: NdjsonFrame[] = [];
  for await (const chunk of stream) out.push(...decoder.push(chunk, false));
  out.push(...decoder.push(new Uint8Array(0), true));
  return out;
}

function unitAt(units: readonly Unit[], index: number): Unit {
  const unit = units[index];
  if (unit === undefined)
    throw new Error(`expected unit ${index} to be present`);
  return unit;
}

async function collectAll<T>(
  iterable: AsyncIterable<NdjsonFrame<T>>
): Promise<NdjsonFrame<T>[]> {
  const out: NdjsonFrame<T>[] = [];
  for await (const f of iterable) out.push(f);
  return out;
}

async function afterTicks<T>(ticks: number, settle: () => T): Promise<T> {
  for (let i = 0; i < ticks; i += 1) await Promise.resolve();
  return settle();
}

type Unit =
  | { readonly ok: true; readonly ticks: number; readonly value: unknown }
  | { readonly ok: false; readonly ticks: number; readonly error: unknown };

const arbUnit: fc.Arbitrary<Unit> = fc.oneof(
  fc.record({
    ok: fc.constant(true as const),
    ticks: fc.nat({ max: 6 }),
    value: arbJsonValue(1),
  }),
  fc.record({
    ok: fc.constant(false as const),
    ticks: fc.nat({ max: 6 }),
    error: fc.oneof(
      fc.string().map((m) => new Error(m)),
      fc.constantFrom(undefined, null, 0, '', 'boom')
    ),
  })
);

function runUnit(unit: Unit): Promise<unknown> {
  return afterTicks(unit.ticks, () => {
    if (unit.ok) return unit.value;
    throw unit.error;
  });
}

function mapError(index: number, error: unknown): NdjsonErrorFrame {
  return {
    frame: 'error',
    index,
    status: 500,
    message: error instanceof Error ? error.message : String(error),
  };
}

function settleUnits(units: readonly Unit[]) {
  return streamParallelIndexed(
    units.length,
    (i) => runUnit(unitAt(units, i)),
    mapError
  );
}

function checkBodyFrame(units: readonly Unit[], f: NdjsonFrame): void {
  if (f.frame === 'end') throw new Error('end frame before the tail');
  const unit = unitAt(units, f.index);
  if (unit.ok) {
    expect(f).toEqual({
      frame: 'result',
      index: f.index,
      result: unit.value,
    });
  } else {
    expect(f).toEqual(mapError(f.index, unit.error));
  }
}

async function checkEachIndexSettlesOnce(
  units: readonly Unit[]
): Promise<void> {
  const frames = await collectAll(settleUnits(units));
  expect(frames.at(-1)).toEqual({ frame: 'end' });
  const body = frames.slice(0, -1);
  expect(body.map((f) => f.frame !== 'end' && f.index).sort()).toEqual(
    units.map((_, i) => i).sort()
  );
  for (const f of body) checkBodyFrame(units, f);
}

async function checkEndToEnd(units: readonly Unit[]): Promise<void> {
  const body = encodeNdjsonReadableStream(settleUnits(units));
  const run = collectIndexedNdjsonStream<unknown>(
    body,
    units.length,
    (raw) => raw
  );
  if (units.every((u) => u.ok)) {
    expect(await run).toEqual(units.map((u) => (u.ok ? u.value : null)));
  } else {
    await expect(run).rejects.toBeInstanceOf(IndexedNdjsonStreamError);
  }
}

function checkAcceptsAdvertisedStream(fallback: string): void {
  expect(acceptsEventStream(eventStreamAcceptHeader(fallback))).toBe(true);
}

function checkAcceptIffContentType(parts: string[]): void {
  const header = parts.join('');
  expect(acceptsEventStream(header)).toBe(
    header.includes(EVENT_STREAM_CONTENT_TYPE)
  );
}

describe('encodeNdjsonReadableStream', () => {
  test('a completed iterable round-trips through bytes unchanged', async () => {
    await assertProperty(
      'drain(encode(frames)) = frames',
      fc.asyncProperty(
        fc.array(arbNdjsonFrame(), { maxLength: 6 }),
        async (frames) => {
          expect(
            await drain(encodeNdjsonReadableStream(iterate(frames, null)))
          ).toEqual(frames);
        }
      )
    );
  });

  test('a throwing iterable ends with its tail error frame, then `end`', async () => {
    await assertProperty(
      'throw ⇒ prefix + tail error + end',
      fc.asyncProperty(
        fc.array(arbNdjsonFrame(), { maxLength: 4 }),
        fc.string({ maxLength: 20 }),
        fc.option(fc.stringMatching(/^[a-z]{1,8}$/), { nil: undefined }),
        async (frames, message, kind) => {
          const error = new Error(message);
          const options =
            kind === undefined
              ? undefined
              : {
                  mapTailError: (e: unknown): NdjsonErrorFrame => ({
                    frame: 'error',
                    index: -1,
                    status: 503,
                    message: e instanceof Error ? e.message : '',
                    kind,
                  }),
                };
          const out = await drain(
            encodeNdjsonReadableStream(iterate(frames, { error }), options)
          );
          const tail: NdjsonErrorFrame =
            kind === undefined
              ? { frame: 'error', index: -1, status: 500, message }
              : { frame: 'error', index: -1, status: 503, message, kind };
          expect(out).toEqual([...frames, tail, { frame: 'end' }]);
        }
      )
    );
  });
});

describe('streamParallelIndexed', () => {
  test('emits one frame per unit (result or error), then exactly one `end`', async () => {
    await assertProperty(
      'every index settles into exactly one frame',
      fc.asyncProperty(
        fc.array(arbUnit, { maxLength: 6 }),
        checkEachIndexSettlesOnce
      )
    );
  });

  test('server → bytes → client restores index order or surfaces the first error', async () => {
    await assertProperty(
      'end-to-end pipeline',
      fc.asyncProperty(fc.array(arbUnit, { maxLength: 6 }), checkEndToEnd)
    );
  });
});

describe('Accept negotiation', () => {
  test('eventStreamAcceptHeader always advertises the event stream', () => {
    assertProperty(
      'acceptsEventStream ∘ eventStreamAcceptHeader = true',
      fc.property(fc.string({ maxLength: 30 }), checkAcceptsAdvertisedStream)
    );
  });

  test('a header accepts the stream iff it names the content type', () => {
    assertProperty(
      'acceptsEventStream ≡ includes',
      fc.property(
        fc.array(
          fc.constantFrom(
            EVENT_STREAM_CONTENT_TYPE,
            'application/json',
            '*/*',
            ', ',
            'text/'
          ),
          { maxLength: 4 }
        ),
        checkAcceptIffContentType
      )
    );
    expect(acceptsEventStream(null)).toBe(false);
    expect(acceptsEventStream(undefined)).toBe(false);
  });
});
