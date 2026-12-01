import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import { registerTables } from '@pkgs/db-schema-root-shared-ts/register-tables';

export const SYNC_ENGINE_MUTATIONS = 'sync_engine_mutations';
export const SYNC_ENGINE_MUTATIONS_APPLIED = 'sync_engine_mutations_applied';
export const SYNC_ENGINE_WRITE_REJECTIONS = 'sync_engine_write_rejections';
export const SYNC_ENGINE_SCOPE_META = 'sync_engine_scope_meta';
export const SYNC_ENGINE_PUSH_APPLIED = 'sync_engine_push_applied';
export const SYNC_ENGINE_TOPIC_SEQ = 'sync_engine_topic_seq';
export const SYNC_ENGINE_RECEIPT_CHECKS = 'sync_engine_receipt_checks';
export const SYNC_ENGINE_OBSERVABILITY_EVENTS =
  'sync_engine_observability_events';
export const SYNC_ENGINE_OPTIMISTIC_PEER_ROWS =
  'sync_engine_optimistic_peer_rows';
export const SYNC_ENGINE_QUERY_SNAPSHOTS = 'sync_engine_query_snapshots';

export const syncEngineMutationsApplied = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_mutations_applied',
  columns: {
    mutation_id: 'text',
    client_id: 'text',
    seq: 'integer',
    status: 'text',
  },
  uniqueIndexes: ['mutation_id'],
  indexes: [['client_id', 'seq'], 'created_at'],
});

export const syncEngineWriteRejections = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_write_rejections',
  columns: {
    mutation_id: 'text',
    client_id: 'text',
    code: 'text',
    message: 'text',
    meta: 'json',
    acknowledged: 'integer',
  },
  indexes: ['client_id', 'mutation_id'],
});

export const syncEngineReceiptChecks = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_receipt_checks',
  columns: {
    checked_through_at: 'timestamp',
    checked_through_id: 'text',
  },
});

export const syncEngineTopicSeq = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_topic_seq',
  columns: {
    topic: 'text',
    n: 'integer',
  },
  uniqueIndexes: ['topic'],
});

export const syncEngineMutations = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_mutations',
  columns: {
    name: 'text',
    args: 'text',
    client_id: 'text',
    seq: 'integer',
    cache_replay_required: 'integer',
    optimistic_writes: 'integer',
    origin_traceparent: 'text',
    origin_session_id: 'text',
    origin_build_sha: 'text',
  },
  indexes: [['client_id', 'seq'], 'cache_replay_required'],
});

export const syncEngineObservabilityEvents = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_observability_events',
  columns: {
    event_name: 'text',
    user_id: 'text',
    session_id: 'text',
    device_id: 'text',
    mutation_id: 'text',
    trace_id: 'text',
    build_sha: 'text',
  },
  indexes: [
    'user_id',
    'session_id',
    'device_id',
    'mutation_id',
    'trace_id',
    'build_sha',
  ],
});

export const syncEngineScopeMeta = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_scope_meta',
  columns: {
    scope_hash: 'text',
    last_active_at: 'timestamp',
    last_checkpoint: 'text',
    last_hash: 'text',
  },
  uniqueIndexes: ['scope_hash'],
});

export const syncEngineQuerySnapshots = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_query_snapshots',
  columns: {
    scope_hash: 'text',
    query_name: 'text',
    kind: 'text',
    state: 'text',
    value: 'text',
    hash: 'text',
    checkpoint: 'text',
    sources: 'text',
    period: 'text',
    bytes: 'integer',
    retention: 'text',
    validated_at: 'timestamp',
    source_as_of: 'timestamp',
    last_read_at: 'timestamp',
  },
  uniqueIndexes: ['scope_hash'],
  indexes: ['kind', 'last_read_at'],
});

export const syncEnginePushApplied = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_push_applied',
  columns: {
    topic: 'text',
    last_push_seq: 'text',
  },
  uniqueIndexes: ['topic'],
});

export const syncEngineOptimisticPeerRows = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_optimistic_peer_rows',
  columns: {
    table_name: 'text',
    row_id: 'text',
    mutation_id: 'text',
  },
  uniqueIndexes: [['table_name', 'row_id']],
});

export const syncEngineServerSchema = registerTables([
  syncEngineMutationsApplied,
  syncEngineWriteRejections,
  syncEngineTopicSeq,
  syncEngineObservabilityEvents,
  syncEngineReceiptChecks,
]);
export const syncEngineLocalSchema = registerTables([
  syncEngineMutations,
  syncEngineScopeMeta,
  syncEngineQuerySnapshots,
  syncEnginePushApplied,
  syncEngineWriteRejections,
  syncEngineOptimisticPeerRows,
]);

export function mutationAppliedId(mutationId: string): string {
  return mutationId;
}

export function topicRowId(topic: string): string {
  return topic;
}

export function scopeMetaId(scopeHash: string): string {
  return scopeHash;
}

export function optimisticPeerRowId(tableName: string, rowId: string): string {
  return `${tableName.length}:${tableName}${rowId.length}:${rowId}`;
}
