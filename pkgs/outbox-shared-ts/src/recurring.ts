import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { isPlainRecord } from '@pkgs/message-shared-ts/message';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { OutboxConsumerRegistry } from './define-consumer';
import { defineOutboxConsumer } from './define-consumer';
import { Outbox } from './outbox';
import type { OutboxConsumerDef } from './types';

export type OutboxRecurringSlot = { readonly slotMs: number };

export function isOutboxRecurringSlot(
  value: unknown
): value is OutboxRecurringSlot {
  return (
    isPlainRecord(value) &&
    typeof value['slotMs'] === 'number' &&
    Number.isSafeInteger(value['slotMs'])
  );
}

export function defineRecurringOutboxConsumer(
  def: Parameters<typeof defineOutboxConsumer<OutboxRecurringSlot>>[0] & {
    readonly everyMs: number;
  }
): OutboxConsumerDef<OutboxRecurringSlot> {
  assert.ok(
    Number.isSafeInteger(def.everyMs) && def.everyMs > 0,
    'recurring outbox consumer needs a positive whole period'
  );
  const { everyMs, ...consumer } = def;
  return { ...defineOutboxConsumer(consumer), recurEveryMs: everyMs };
}

export function recurringSlotOf(nowMs: number, everyMs: number): number {
  return Math.floor(nowMs / everyMs) * everyMs;
}

export async function ensureRecurringOutboxEvents(
  db: SqlClient,
  deps: {
    readonly clock: Clock;
    readonly registry: OutboxConsumerRegistry;
  }
): Promise<void> {
  const nowMs = deps.clock.now();
  for (const consumer of deps.registry.all()) {
    if (consumer.recurEveryMs === undefined) continue;
    const slotMs = recurringSlotOf(nowMs, consumer.recurEveryMs);
    const id = `recurring:${consumer.id}:${String(slotMs)}`;
    await db.transaction((tx) =>
      new Outbox({
        tx,
        env: { now: () => new Date(nowMs), createId: () => id },
      }).send({
        id,
        message: consumer.on({ slotMs }),
        availableAt: new Date(slotMs),
      })
    );
  }
}
