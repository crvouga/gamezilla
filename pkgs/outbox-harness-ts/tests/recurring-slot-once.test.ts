import { expect, test } from 'bun:test';
import { createMessageNamespace } from '@pkgs/message-shared-ts/message';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import {
  defineRecurringOutboxConsumer,
  ensureRecurringOutboxEvents,
  isOutboxRecurringSlot,
} from '@pkgs/outbox-shared-ts/recurring';
import { syncOutboxSubscriptions } from '@pkgs/outbox-shared-ts/subscriptions';
import { openDueWork, Ping } from './due-work-fixture';

const due = createMessageNamespace('outbox', 'recurring-slot')(
  'due',
  isOutboxRecurringSlot
);

function recurring(id: string, runs: string[]) {
  return defineRecurringOutboxConsumer({
    id,
    on: due,
    everyMs: 60_000,
    handler: async (_ctx, payload) => {
      runs.push(`${id}:${String(payload.slotMs)}`);
    },
  });
}

// regression: outbox-recurring-slot-shared-type-runs-twice
test('a second consumer of a recurring message is refused, so no slot runs twice', () => {
  const registry = new OutboxConsumerRegistry();
  registry.register(recurring('first', []));
  expect(() => registry.register(recurring('second', []))).toThrow(
    'a recurring outbox consumer must be the only consumer of'
  );
  expect(() =>
    registry.register({ id: 'listener', on: due, handler: async () => {} })
  ).toThrow('a recurring outbox consumer must be the only consumer of');
  const plain = new OutboxConsumerRegistry();
  plain.register({ id: 'listener', on: due, handler: async () => {} });
  expect(() => plain.register(recurring('late', []))).toThrow(
    'a recurring outbox consumer must be the only consumer of'
  );
  expect(registry.all().map((consumer) => consumer.id)).toEqual(['first']);
});

test('a recurring consumer runs once per slot however many rounds in that slot create it', async () => {
  const h = await openDueWork();
  try {
    const runs: string[] = [];
    h.registry.register(recurring('only', runs));
    h.registry.register({ id: 'ping', on: Ping, handler: async () => {} });
    const deps = { clock: h.deps.clock, registry: h.registry };
    await syncOutboxSubscriptions(h.db, deps);
    await ensureRecurringOutboxEvents(h.db, deps);
    await drainOutbox(h.deps);
    h.advance(59_999);
    await ensureRecurringOutboxEvents(h.db, deps);
    await drainOutbox(h.deps);
    expect(runs).toHaveLength(1);
    h.advance(1);
    await ensureRecurringOutboxEvents(h.db, deps);
    await drainOutbox(h.deps);
    expect(runs).toHaveLength(2);
  } finally {
    await h.db.disconnect();
  }
});
