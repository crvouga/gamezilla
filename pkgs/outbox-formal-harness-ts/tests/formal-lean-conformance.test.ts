import { describe, expect, test } from 'bun:test';
import { createMessageNamespace } from '@pkgs/message-shared-ts/message';
import {
  field,
  items,
  maybeNatural,
  naturals,
} from '@pkgs/outbox-formal-harness-ts/formal-json';
import { buildLean, leanVectors } from '@pkgs/outbox-formal-harness-ts/lean';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { groupMissingFromRows } from '@pkgs/outbox-shared-ts/ensure-deliveries';
import { recurringSlotOf } from '@pkgs/outbox-shared-ts/recurring';
import { planSubscriptionSync } from '@pkgs/outbox-shared-ts/subscriptions';

const REGISTRY: Readonly<Record<string, readonly number[]>> = {
  '0': [10, 11],
  '1': [12],
};

const message = createMessageNamespace('outbox-formal', 'conformance');
const TAGS = [0, 1, 2].map((type) =>
  message(`type-${String(type)}`, (_payload): _payload is unknown => true)
);

function typeName(type: number): string {
  const tag = TAGS[type];
  if (tag === undefined) throw new Error(`no tag for type ${String(type)}`);
  return tag.type;
}

function consumerName(consumer: number): string {
  return `consumer-${String(consumer)}`;
}

function eventName(event: number): string {
  return `event-${String(event)}`;
}

function registry(): OutboxConsumerRegistry {
  const built = new OutboxConsumerRegistry();
  for (const [type, consumers] of Object.entries(REGISTRY)) {
    const tag = TAGS[Number(type)];
    if (tag === undefined) throw new Error(`no tag for type ${type}`);
    for (const consumer of consumers)
      built.register({
        id: consumerName(consumer),
        on: tag,
        handler: async () => undefined,
      });
  }
  return built;
}

function pairs(
  value: unknown,
  what: string
): readonly (readonly [number, number])[] {
  return items(value, what).map((pair) => {
    const [a, b] = naturals(pair, what);
    if (a === undefined || b === undefined) throw new Error(`${what} pair`);
    return [a, b] as const;
  });
}

function nat(entry: unknown, key: string): number {
  return naturals([field(entry, key)], key)[0] ?? 0;
}

function rowOf(row: unknown) {
  const existing = maybeNatural(field(row, 'existing'), 'existing');
  return {
    event_id: eventName(nat(row, 'event')),
    type: typeName(nat(row, 'type')),
    available_at: '2026-10-01T00:00:00.000Z',
    existing_consumer_id: existing === null ? null : consumerName(existing),
  };
}

function expectMissingMatches(
  entry: unknown,
  consumers: OutboxConsumerRegistry
) {
  const rows = items(field(entry, 'rows'), 'rows').map(rowOf);
  const typescript = groupMissingFromRows(
    rows,
    consumers,
    nat(entry, 'limit')
  ).map((candidate) => [candidate.event_id, candidate.consumer_id]);
  const lean = pairs(field(entry, 'missing'), 'missing').map(
    ([event, consumer]) => [eventName(event), consumerName(consumer)]
  );
  expect(typescript, JSON.stringify(entry)).toEqual(lean);
}

function expectSlotMatches(entry: unknown) {
  const [now, every, slot] = naturals(entry, 'slot');
  expect(recurringSlotOf(now ?? -1, every ?? -1), JSON.stringify(entry)).toBe(
    slot ?? -1
  );
}

function tableOf(value: unknown): ReadonlyMap<string, string> {
  return new Map(
    pairs(value, 'table').map(([id, type]) => [
      consumerName(id),
      typeName(type),
    ])
  );
}

function expectSyncMatches(entry: unknown) {
  const plan = planSubscriptionSync(
    tableOf(field(entry, 'wanted')),
    tableOf(field(entry, 'current'))
  );
  expect(
    {
      retired: plan.retired,
      changed: plan.changed.map(([id, type]) => [id, type]),
    },
    JSON.stringify(entry)
  ).toEqual({
    retired: naturals(field(entry, 'retired'), 'retired').map(consumerName),
    changed: pairs(field(entry, 'changed'), 'changed').map(([id, type]) => [
      consumerName(id),
      typeName(type),
    ]),
  });
}

describe('the TypeScript outbox agrees with the proved Lean model', () => {
  const build = buildLean();
  const vectors: unknown = build.ok ? leanVectors() : null;

  test('missing-delivery grouping matches on every row list of up to three rows and every limit', () => {
    expect(build.ok, build.output).toBe(true);
    expect(field(vectors, 'registry')).toEqual(REGISTRY);
    const consumers = registry();
    const cases = items(field(vectors, 'missing'), 'missing');
    expect(cases.length).toBeGreaterThan(10_000);
    for (const entry of cases) expectMissingMatches(entry, consumers);
  }, 300_000);

  test('recurring slots match for every time and period in the grid', () => {
    expect(build.ok, build.output).toBe(true);
    const cases = items(field(vectors, 'slots'), 'slots');
    expect(cases.length).toBeGreaterThan(200);
    for (const entry of cases) expectSlotMatches(entry);
  }, 300_000);

  test('the subscription sync plan matches for every pair of tables over three ids', () => {
    expect(build.ok, build.output).toBe(true);
    const cases = items(field(vectors, 'sync'), 'sync');
    expect(cases.length).toBeGreaterThan(2_000);
    for (const entry of cases) expectSyncMatches(entry);
  }, 300_000);
});
