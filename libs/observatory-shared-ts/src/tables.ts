import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';

export const observatoryLiveSessions = defineTable({
  domain: 'population',
  name: 'population_live_sessions',
  columns: {
    account_id: 'text',
    device_id: 'text',
    place: 'text',
    activity: 'text',
    game: 'text',
    heartbeat_at: 'timestamp',
    frame: 'text',
    frame_at: 'timestamp',
  },
  uniqueIndexes: [['account_id', 'device_id']],
  indexes: ['heartbeat_at'],
});
export const observatoryLiveWatches = defineTable({
  domain: 'population',
  name: 'population_live_watches',
  columns: {
    account_id: 'text',
    device_id: 'text',
    watched_until: 'timestamp',
  },
  uniqueIndexes: [['account_id', 'device_id']],
});
export const OBSERVATORY_TABLES = [
  observatoryLiveSessions,
  observatoryLiveWatches,
] as const;
