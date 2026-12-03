import { GAME_PLATFORM_NAMESPACE } from '@libs/game-matchmaking-shared-ts/durable-names';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';

export const catalogueLoadTable = defineTable({
  domain: GAME_PLATFORM_NAMESPACE,
  name: 'chess_puzzle_load',
  columns: {
    source_etag: 'text',
    cursor: 'text',
    finished_at: 'timestamp',
    status: 'text',
    requested_by: 'text',
    object_key: 'text',
    processed_rows: 'integer',
    inserted_rows: 'integer',
    failed_rows: 'integer',
    updated_rows: 'integer',
    duplicate_rows: 'integer',
    total_chunks: 'integer',
    completed_chunks: 'integer',
    pool_rows: 'integer',
    error: 'text',
  },
});
