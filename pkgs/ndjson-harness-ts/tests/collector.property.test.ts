import { describe, expect, test } from 'bun:test';
import { collectIndexedNdjsonStream } from '@pkgs/ndjson-client-ts/consume-stream';
import { IndexedNdjsonCollector } from '@pkgs/ndjson-client-ts/indexed-collector';
import { IndexedNdjsonStreamError } from '@pkgs/ndjson-client-ts/stream-error';
import { encodeNdjsonFrame } from '@pkgs/ndjson-shared-ts/encode';
import type {
  NdjsonErrorFrame,
  NdjsonFrame,
} from '@pkgs/ndjson-shared-ts/frames';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { arbJsonValue } from '@pkgs/property-shared-ts/json';
import fc from 'fast-check';
import {
  arbNdjsonFrame,
  splitBytes,
  streamOf,
} from './ndjson-frame-arbitraries';

type Outcome =
  | { readonly kind: 'push-throws'; readonly at: number }
  | { readonly kind: 'stream-error'; readonly first: NdjsonErrorFrame }
  | { readonly kind: 'truncated' }
  | { readonly kind: 'omitted'; readonly index: number }
  | { readonly kind: 'ok'; readonly results: unknown[] };

type Batch = [number, NdjsonFrame[]];

function model(expected: number, frames: NdjsonFrame[]): Outcome {
  const firstEnd = frames.findIndex((f) => f.frame === 'end');
  const violation = frames.findIndex(
    (f, i) =>
      (firstEnd >= 0 && i > firstEnd) ||
      (f.frame === 'result' && (f.index < 0 || f.index >= expected))
  );
  if (violation >= 0) return { kind: 'push-throws', at: violation };
  const first = frames.find((f) => f.frame === 'error');
  if (first !== undefined) return { kind: 'stream-error', first };
  if (firstEnd < 0) return { kind: 'truncated' };
  const slots = new Map<number, unknown>();
  for (const f of frames)
    if (f.frame === 'result') slots.set(f.index, f.result);
  for (let i = 0; i < expected; i += 1) {
    if (!slots.has(i)) return { kind: 'omitted', index: i };
  }
  return {
    kind: 'ok',
    results: Array.from({ length: expected }, (_, i) => slots.get(i)),
  };
}

function asStreamError(thrown: unknown): IndexedNdjsonStreamError {
  if (thrown instanceof IndexedNdjsonStreamError) return thrown;
  throw new Error(
    `expected an IndexedNdjsonStreamError, got ${String(thrown)}`
  );
}

function messageOf(thrown: unknown): string {
  return thrown instanceof Error ? thrown.message : '';
}

function errorFields(e: IndexedNdjsonStreamError): Record<string, unknown> {
  return {
    status: e.status,
    index: e.index,
    message: e.message,
    kind: e.kind,
    context: e.context,
  };
}

function expectOutcome(run: () => unknown[], outcome: Outcome): void {
  if (outcome.kind === 'ok') {
    expect(run()).toEqual(outcome.results);
    return;
  }
  let thrown: unknown = null;
  try {
    run();
  } catch (e: unknown) {
    thrown = e;
  }
  if (outcome.kind === 'stream-error') {
    expect(thrown).toBeInstanceOf(IndexedNdjsonStreamError);
    const f = outcome.first;
    expect(errorFields(asStreamError(thrown))).toEqual({
      status: f.status,
      index: f.index,
      message: f.message,
      kind: f.kind,
      context: f.context,
    });
    return;
  }
  expect(thrown).toBeInstanceOf(Error);
  expect(thrown).not.toBeInstanceOf(IndexedNdjsonStreamError);
  if (outcome.kind === 'truncated') {
    expect(messageOf(thrown)).toMatch(/truncated transport/);
  }
  if (outcome.kind === 'omitted') {
    expect(messageOf(thrown)).toContain(`index=${outcome.index}`);
  }
}

const MAX_EXPECTED = 5;
const arbValue = arbJsonValue(2);
const arbAnyFrame = arbNdjsonFrame(MAX_EXPECTED);

const arbCompleteBatch = fc
  .integer({ min: 0, max: MAX_EXPECTED })
  .chain((expected) =>
    fc.tuple(
      fc.constant(expected),
      fc.shuffledSubarray(
        Array.from({ length: expected }, (_, i) => i),
        { minLength: expected, maxLength: expected }
      ),
      fc.array(arbValue, { minLength: expected, maxLength: expected }),
      fc.array(arbAnyFrame, { maxLength: 3 })
    )
  )
  .map(
    ([expected, order, values, extra]): Batch => [
      expected,
      [
        ...extra.filter(
          (f) => f.frame === 'result' && f.index >= 0 && f.index < expected
        ),
        ...order.map(
          (index): NdjsonFrame => ({
            frame: 'result',
            index,
            result: values[index] ?? null,
          })
        ),
        { frame: 'end' },
      ],
    ]
  );

const arbAnyBatch = fc.tuple(
  fc.integer({ min: 0, max: MAX_EXPECTED - 1 }),
  fc.array(arbAnyFrame, { maxLength: 8 })
);

const arbBatch = fc.oneof(arbCompleteBatch, arbAnyBatch);

const arbBadBatchSize = fc.oneof(
  fc.integer({ max: -1 }),
  fc.double().filter((n) => !Number.isInteger(n))
);

function runCollector(expected: number, frames: NdjsonFrame[]): unknown[] {
  const collector = new IndexedNdjsonCollector<unknown>(expected);
  for (const frame of frames) collector.push(frame);
  return collector.finalize();
}

function expectPushThrowsAt(
  expected: number,
  frames: NdjsonFrame[],
  at: number
): void {
  const collector = new IndexedNdjsonCollector<unknown>(expected);
  for (const f of frames.slice(0, at)) collector.push(f);
  const violating = frames[at];
  if (violating === undefined) {
    throw new Error('expected the violating frame to be present');
  }
  expect(() => collector.push(violating)).toThrow(/ndjson:/);
}

function checkBatchAgainstModel([expected, frames]: Batch): void {
  const outcome = model(expected, frames);
  if (outcome.kind === 'push-throws') {
    expectPushThrowsAt(expected, frames, outcome.at);
    return;
  }
  expectOutcome(() => runCollector(expected, frames), outcome);
}

function checkOnErrorFrameOrder([expected, frames]: Batch): void {
  const seen: NdjsonErrorFrame[] = [];
  const collector = new IndexedNdjsonCollector<unknown>(expected, {
    onErrorFrame: (f) => seen.push(f),
  });
  const accepted: NdjsonFrame[] = [];
  for (const frame of frames) {
    try {
      collector.push(frame);
      accepted.push(frame);
    } catch {
      break;
    }
  }
  expect(seen).toEqual(accepted.filter((f) => f.frame === 'error'));
}

function expectBadBatchSizeRefused(expected: number): void {
  expect(() => new IndexedNdjsonCollector(expected)).toThrow();
}

async function checkStreamAgainstModel(
  [expected, frames]: Batch,
  cuts: number[]
): Promise<void> {
  const bytes = new TextEncoder().encode(
    frames.map((f) => encodeNdjsonFrame(f)).join('')
  );
  const run = collectIndexedNdjsonStream<unknown>(
    streamOf(splitBytes(bytes, cuts)),
    expected,
    (raw) => raw
  );
  const outcome = model(expected, frames);
  if (outcome.kind === 'push-throws') {
    await expect(run).rejects.toThrow(/ndjson:/);
    return;
  }
  const settled = await run.then(
    (results) => () => results,
    (error: unknown) => () => {
      throw error;
    }
  );
  expectOutcome(settled, outcome);
}

describe('IndexedNdjsonCollector matches the wire-contract model', () => {
  test('push + finalize ≡ model', () => {
    assertProperty(
      'collector ≡ model',
      fc.property(arbBatch, checkBatchAgainstModel)
    );
  });

  test('onErrorFrame fires once per error frame, in order', () => {
    assertProperty(
      'onErrorFrame sees every error frame',
      fc.property(arbAnyBatch, checkOnErrorFrameOrder)
    );
  });

  test('a non-integer or negative batch size is refused', () => {
    assertProperty(
      'bad expected ⇒ throws',
      fc.property(arbBadBatchSize, expectBadBatchSizeRefused)
    );
  });
});

describe('collectIndexedNdjsonStream', () => {
  test('bytes over any chunking ≡ model', async () => {
    await assertProperty(
      'collectIndexedNdjsonStream ≡ model',
      fc.asyncProperty(
        arbBatch,
        fc.array(fc.nat({ max: 400 }), { maxLength: 6 }),
        checkStreamAgainstModel
      )
    );
  });

  test('a missing body is refused', async () => {
    await expect(
      collectIndexedNdjsonStream(null, 1, (raw) => raw)
    ).rejects.toThrow(/missing body/);
  });
});
