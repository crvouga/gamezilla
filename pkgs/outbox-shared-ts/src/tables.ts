import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';

export const OUTBOX_EVENTS_TABLE = 'outbox_events';
export const OUTBOX_DELIVERIES_TABLE = 'outbox_deliveries';
export const OUTBOX_SUBSCRIPTIONS_TABLE = 'outbox_subscriptions';

export const outboxEvents = defineTable({
  domain: 'outbox',
  name: 'outbox_events',
  columns: {
    type: 'text',
    payload: 'json',
    available_at: 'timestamp',
    causation_id: 'text',
  },
  indexes: [
    ['type', 'created_at'],
    'available_at',
    'causation_id',
    'created_at',
  ],
});

export const outboxDeliveries = defineTable({
  domain: 'outbox',
  name: 'outbox_deliveries',
  columns: {
    event_id: 'text',
    consumer_id: 'text',
    attempts: 'integer',
    available_at: 'timestamp',
    processed_at: 'timestamp',
    last_error: 'text',
    claimed_until: 'timestamp',
  },
  indexes: [
    ['processed_at', 'available_at'],
    ['consumer_id', 'processed_at', 'available_at'],
  ],
  uniqueIndexes: [['event_id', 'consumer_id']],
});

export const outboxDrainRounds = defineTable({
  domain: 'outbox',
  name: 'outbox_drain_rounds',
  columns: {
    holder: 'text',
    held_until: 'timestamp',
    reconciled_until: 'timestamp',
  },
});

export const outboxSubscriptions = defineTable({
  domain: 'outbox',
  name: 'outbox_subscriptions',
  columns: {
    type: 'text',
  },
  indexes: ['type'],
});

export const OUTBOX_TABLES = [
  outboxEvents,
  outboxDeliveries,
  outboxDrainRounds,
  outboxSubscriptions,
] as const;

export const outboxSchema = registerTables([...OUTBOX_TABLES]);
