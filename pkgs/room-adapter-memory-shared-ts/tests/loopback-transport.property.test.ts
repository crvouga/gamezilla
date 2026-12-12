import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type { LoopbackRoomHost } from '@pkgs/room-adapter-memory-shared-ts/loopback-transport';
import { LoopbackRoomTransport } from '@pkgs/room-adapter-memory-shared-ts/loopback-transport';
import fc from 'fast-check';

type Frame = {
  readonly id: number;
  readonly yields: number;
  readonly fails: boolean;
};

async function yieldTimes(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await Promise.resolve();
}

function createHost(frames: readonly Frame[]) {
  const log: string[] = [];
  const registered = new Map<string, (payload: unknown) => void>();
  let active = 0;
  let maxActive = 0;
  const host: LoopbackRoomHost = {
    attach({ id, send }) {
      registered.set(id, send);
      return {
        close: () => {
          registered.delete(id);
        },
        receive: async (raw) => {
          if (typeof raw !== 'number')
            throw new TypeError(`expected a frame index, got ${typeof raw}`);
          const frame = present(frames[raw], 'frames[raw]');
          active += 1;
          maxActive = Math.max(maxActive, active);
          log.push(`start:${frame.id}`);
          await yieldTimes(frame.yields);
          log.push(`end:${frame.id}`);
          active -= 1;
          if (frame.fails) throw new Error(`host:${frame.id}`);
          registered.get('conn')?.({ echo: frame.id });
        },
      };
    },
  };
  return { host, log, registered, maxActive: () => maxActive };
}

const arbFrames = fc
  .array(fc.record({ yields: fc.nat({ max: 4 }), fails: fc.boolean() }), {
    maxLength: 8,
  })
  .map((fs) => fs.map((f, id): Frame => ({ ...f, id })));

function describeError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function expectedLog(frames: readonly Frame[]): string[] {
  return frames.flatMap((f) => [`start:${f.id}`, `end:${f.id}`]);
}

function expectedErrors(frames: readonly Frame[]): string[] {
  return frames.filter((f) => f.fails).map((f) => `host:${f.id}`);
}

function expectedEchoes(frames: readonly Frame[]): { echo: number }[] {
  return frames.filter((f) => !f.fails).map((f) => ({ echo: f.id }));
}

async function waitForOutcomes(
  received: unknown[],
  errors: string[],
  total: number
): Promise<void> {
  for (let i = 0; i < 1000 && received.length + errors.length < total; i++) {
    await Promise.resolve();
  }
}

async function checkSendSerialization(frames: readonly Frame[]): Promise<void> {
  const h = createHost(frames);
  const t = new LoopbackRoomTransport({
    server: h.host,
    connectionId: 'conn',
    identity: 'user-1',
    clientId: 'client-1',
  });
  const received: unknown[] = [];
  const errors: string[] = [];
  let opens = 0;
  t.subscribe((raw) => received.push(raw));
  t.onHandlers({
    onOpen: () => {
      opens += 1;
    },
    onError: (e) => errors.push(describeError(e)),
  });
  await t.connect();
  await t.connect();
  expect(opens).toBe(2);
  expect(t.isConnected).toBe(true);
  expect([...h.registered.keys()]).toEqual(['conn']);

  for (const f of frames) {
    t.sendJson(f.id);
  }
  await waitForOutcomes(received, errors, frames.length);

  expect(h.log).toEqual(expectedLog(frames));
  expect(h.maxActive()).toBeLessThanOrEqual(1);
  expect(errors).toEqual(expectedErrors(frames));
  expect(received).toEqual(expectedEchoes(frames));

  t.destroy();
  expect(t.isConnected).toBe(false);
  expect(h.registered.size).toBe(0);
}

describe('LoopbackRoomTransport properties', () => {
  test('sends are serialized in order; failures surface via onError without stalling the chain', async () => {
    await assertProperty(
      'send serialization',
      fc.asyncProperty(arbFrames, checkSendSerialization)
    );
  });
});
