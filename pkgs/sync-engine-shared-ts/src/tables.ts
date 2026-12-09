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
export const SYNC_ENGINE_OPERATIONS = 'sync_engine_operations';
export const SYNC_ENGINE_OPERATION_STEPS = 'sync_engine_operation_steps';
export const SYNC_ENGINE_EXTERNAL_EVENTS = 'sync_engine_external_events';
export const SYNC_ENGINE_BLOBS = 'sync_engine_blobs';
export const SYNC_ENGINE_BLOB_CHUNKS = 'sync_engine_blob_chunks';
export const SYNC_ENGINE_BLOB_REFS = 'sync_engine_blob_refs';
export const SYNC_ENGINE_STAGED_BLOBS = 'sync_engine_staged_blobs';
export const SYNC_ENGINE_STAGED_BLOB_CHUNKS = 'sync_engine_staged_blob_chunks';
export const SYNC_ENGINE_STAGED_MUTATION_BLOBS =
  'sync_engine_staged_mutation_blobs';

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

export const syncEngineOperations = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_operations',
  columns: {
    mutation_id: 'text',
    name: 'text',
    actor_id: 'text',
    account_id: 'text',
    device_id: 'text',
    is_anon: 'integer',
    client_id: 'text',
    args: 'text',
    args_hash: 'text',
    serial_key: 'text',
    status: 'text',
    attempts: 'integer',
    next_attempt_at: 'timestamp',
    lease_owner: 'text',
    lease_until: 'timestamp',
    expires_at: 'timestamp',
    accepted_at: 'timestamp',
    completed_at: 'timestamp',
    reason: 'text',
    result: 'text',
    action: 'text',
    action_expires_at: 'timestamp',
    action_device_id: 'text',
    error_code: 'text',
    error_message: 'text',
  },
  uniqueIndexes: ['mutation_id'],
  indexes: [
    ['status', 'next_attempt_at'],
    ['serial_key', 'created_at'],
    'actor_id',
  ],
});

export const syncEngineOperationSteps = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_operation_steps',
  columns: {
    mutation_id: 'text',
    step_key: 'text',
    idempotency_key: 'text',
    status: 'text',
    attempts: 'integer',
    started_at: 'timestamp',
    completed_at: 'timestamp',
    result: 'text',
  },
  uniqueIndexes: [['mutation_id', 'step_key']],
});

export const syncEngineExternalEvents = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_external_events',
  columns: {
    source: 'text',
    event_id: 'text',
    order_key: 'text',
    payload: 'text',
    status: 'text',
    attempts: 'integer',
    next_attempt_at: 'timestamp',
    lease_until: 'timestamp',
    processed_at: 'timestamp',
    last_error: 'text',
  },
  uniqueIndexes: [['source', 'event_id']],
  indexes: [['status', 'next_attempt_at']],
});

export const syncEngineBlobs = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_blobs',
  columns: {
    blob_id: 'text',
    actor_id: 'text',
    size: 'integer',
    content_type: 'text',
    sha256: 'text',
    state: 'text',
    received_bytes: 'integer',
    expires_at: 'timestamp',
    ready_at: 'timestamp',
  },
  uniqueIndexes: ['blob_id'],
  indexes: ['actor_id', ['state', 'expires_at']],
});

export const syncEngineBlobChunks = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_blob_chunks',
  columns: {
    blob_id: 'text',
    chunk_index: 'integer',
    size: 'integer',
    sha256: 'text',
  },
  uniqueIndexes: [['blob_id', 'chunk_index']],
});

export const syncEngineBlobRefs = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_blob_refs',
  columns: {
    blob_id: 'text',
    mutation_id: 'text',
  },
  uniqueIndexes: [['blob_id', 'mutation_id']],
  indexes: ['mutation_id'],
});

export const syncEngineStagedBlobs = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_staged_blobs',
  columns: {
    blob_id: 'text',
    content_type: 'text',
    size: 'integer',
    sha256: 'text',
    chunk_count: 'integer',
    uploaded_bytes: 'integer',
    state: 'text',
    error_code: 'text',
  },
  uniqueIndexes: ['blob_id'],
  indexes: ['state'],
});

export const syncEngineStagedBlobChunks = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_staged_blob_chunks',
  columns: {
    blob_id: 'text',
    chunk_index: 'integer',
    data: 'text',
    uploaded: 'integer',
  },
  uniqueIndexes: [['blob_id', 'chunk_index']],
});

export const syncEngineStagedMutationBlobs = defineTable({
  domain: 'sync_engine',
  name: 'sync_engine_staged_mutation_blobs',
  columns: {
    mutation_id: 'text',
    blob_id: 'text',
  },
  uniqueIndexes: [['mutation_id', 'blob_id']],
  indexes: ['blob_id'],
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
  indexes: [
    ['client_id', 'seq'],
    ['client_id', 'name', 'seq'],
    'cache_replay_required',
  ],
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
  indexes: ['user_id', 'session_id', 'device_id', 'mutation_id', 'build_sha'],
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
  syncEngineOperations,
  syncEngineOperationSteps,
  syncEngineExternalEvents,
  syncEngineBlobs,
  syncEngineBlobChunks,
  syncEngineBlobRefs,
]);
export const syncEngineLocalSchema = registerTables([
  syncEngineMutations,
  syncEngineScopeMeta,
  syncEngineQuerySnapshots,
  syncEnginePushApplied,
  syncEngineWriteRejections,
  syncEngineOptimisticPeerRows,
  syncEngineStagedBlobs,
  syncEngineStagedBlobChunks,
  syncEngineStagedMutationBlobs,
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
