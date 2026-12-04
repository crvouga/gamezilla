import { describe, expect, test } from 'bun:test';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import { defineRuntime } from '@pkgs/harness-root-shared-ts/define-runtime';
import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';
import type {
  NotificationFault,
  NotificationGate,
  NotificationPolicy,
  NotificationRoute,
} from '@pkgs/harness-root-shared-ts/notification-policy';
import { createNotificationGate } from '@pkgs/harness-root-shared-ts/notification-policy';
import { virtualTimeRuntime } from '@pkgs/harness-root-shared-ts/virtual-time-runtime';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

type Arrival = {
  readonly channel: string;
  readonly id: number;
  readonly route: NotificationRoute;
  readonly atMs: number;
};

type Notifications = {
  readonly gate: NotificationGate;
  readonly arrivals: Arrival[];
  readonly now: () => number;
};

const CHANNELS = ['webhook', 'push'] as const;

const notificationSystem = defineSystem({
  name: 'notification-policy',
  create: (session): Notifications => ({
    gate: createNotificationGate({ timers: session.ports.timers }),
    arrivals: [],
    now: () => session.ports.clock.now(),
  }),
  runtimes: [
    defineRuntime({
      default: true,
      name: 'virtual',
      create: () => virtualTimeRuntime(),
    }),
  ],
});

const notifyAll = defineAction({
  name: 'notifyAll',
  act: async (
    s: Notifications,
    policy: NotificationPolicy,
    messages: readonly (typeof CHANNELS)[number][]
  ) => {
    s.gate.setPolicy(policy);
    await Promise.all(
      messages.map((channel, id) =>
        s.gate.notify(channel, (route) => {
          s.arrivals.push({ channel, id, route, atMs: s.now() });
        })
      )
    );
  },
});

const SETTLE_MS = 10_000;

async function deliver(
  seed: number,
  fault: NotificationFault,
  messages: readonly (typeof CHANNELS)[number][]
) {
  await using run = await notificationSystem.run({ seed });
  await run.apply(notifyAll, { seed, fault }, messages);
  const immediate = await run.read((s) => s.arrivals.length);
  await run.advanceTime(SETTLE_MS);
  return {
    immediate,
    arrivals: await run.read((s) => [...s.arrivals]),
    pending: await run.read((s) => s.gate.pending()),
    tally: await run.read((s) => s.gate.tally()),
  };
}

const arbFault: fc.Arbitrary<NotificationFault> = fc.oneof(
  fc.constant({ kind: 'deliver' as const }),
  fc.constant({ kind: 'suppress' as const }),
  fc
    .double({ min: 0, max: 1, noNaN: true })
    .map((probability) => ({ kind: 'drop' as const, probability })),
  fc
    .integer({ min: 1, max: 4 })
    .map((copies) => ({ kind: 'duplicate' as const, copies })),
  fc
    .integer({ min: 0, max: 5000 })
    .map((ms) => ({ kind: 'delay' as const, ms })),
  fc
    .integer({ min: 0, max: 5000 })
    .map((windowMs) => ({ kind: 'reorder' as const, windowMs })),
  fc
    .constantFrom('wrong-endpoint' as const, 'wrong-secret' as const)
    .map((route) => ({ kind: 'misconfigure-endpoint' as const, route }))
);

const arbMessages = fc.array(fc.constantFrom(...CHANNELS), {
  minLength: 1,
  maxLength: 12,
});

function ids(arrivals: readonly Arrival[]): number[] {
  return arrivals.map((arrival) => arrival.id);
}

function indexesOf(messages: readonly unknown[]): number[] {
  return messages.map((_, id) => id);
}

function routesFollowFault(
  arrivals: readonly Arrival[],
  misdirected: boolean
): boolean {
  return arrivals.every((a) => (a.route === 'configured') !== misdirected);
}

type Delivery = {
  readonly sent: readonly number[];
  readonly immediate: number;
  readonly arrivals: readonly Arrival[];
};

function checkPromise(fault: NotificationFault, delivery: Delivery): void {
  const { sent, immediate, arrivals } = delivery;
  switch (fault.kind) {
    case 'deliver':
      expect(ids(arrivals)).toEqual([...sent]);
      expect(immediate).toBe(sent.length);
      return;
    case 'suppress':
      expect(arrivals).toEqual([]);
      return;
    case 'drop':
      expect(sent).toEqual(expect.arrayContaining(ids(arrivals)));
      expect(new Set(ids(arrivals)).size).toBe(arrivals.length);
      return;
    case 'duplicate':
      expect(arrivals).toHaveLength(sent.length * fault.copies);
      return;
    case 'delay':
      expect(sorted(ids(arrivals))).toEqual([...sent]);
      expect(arrivals.every((a) => a.atMs >= fault.ms)).toBe(true);
      return;
    case 'reorder':
      expect(sorted(ids(arrivals))).toEqual([...sent]);
      return;
    case 'misconfigure-endpoint':
      expect(arrivals.map((a) => a.route)).toEqual(sent.map(() => fault.route));
      return;
  }
}

function sorted(values: readonly number[]): number[] {
  return [...values].sort((a, b) => a - b);
}

describe('a notification policy', () => {
  test('the same seed and policy give the same deliveries', async () => {
    await assertProperty(
      'notification-policy-determinism',
      fc.asyncProperty(
        fc.integer({ min: 1, max: 1_000_000 }),
        arbFault,
        arbMessages,
        async (seed, fault, messages) => {
          expect(await deliver(seed, fault, messages)).toEqual(
            await deliver(seed, fault, messages)
          );
        }
      )
    );
  });

  test('every fault settles with nothing left waiting and keeps its promise about each message', async () => {
    await assertProperty(
      'notification-policy-faults',
      fc.asyncProperty(
        fc.integer({ min: 1, max: 1_000_000 }),
        arbFault,
        arbMessages,
        async (seed, fault, messages) => {
          const delivery = await deliver(seed, fault, messages);
          expect(delivery.pending).toBe(0);
          const misdirected = fault.kind === 'misconfigure-endpoint';
          expect(routesFollowFault(delivery.arrivals, misdirected)).toBe(true);
          checkPromise(fault, {
            sent: indexesOf(messages),
            immediate: delivery.immediate,
            arrivals: delivery.arrivals,
          });
        }
      )
    );
  });

  test('a channel can be singled out while every other one keeps its delivery', async () => {
    await using run = await notificationSystem.run({ seed: 3 });
    await run.apply(
      notifyAll,
      {
        seed: 3,
        fault: { kind: 'deliver' },
        channels: { webhook: { kind: 'suppress' } },
      },
      ['webhook', 'push', 'webhook']
    );
    expect(await run.read((s) => ids(s.arrivals))).toEqual([1]);
  });
});
