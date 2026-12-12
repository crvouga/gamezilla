import {
  DEFAULT_SYNTHETIC_POPULATION_CONFIG,
  type SyntheticPopulationConfig,
  syntheticPopulationConfigSchema,
} from '@libs/synthetic-population-shared-ts/config';
import sql, { idents } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';
import {
  activityCountRowSchema,
  configRowSchema,
  eventRowSchema,
  idRowSchema,
  type PopulationReadDb,
  selectRows,
  userRowSchema,
  workerCountRowSchema,
  workerRowSchema,
} from './population-rows';
import type {
  EventRecord,
  SyntheticPopulationPorts,
  UserRecord,
  WorkerRecord,
} from './records';
import { isoAt, jsonValue } from './records';

const EPOCH_ISO = '1970-01-01T00:00:00.000Z';

export const USER_COLUMNS = [
  'id',
  'account_id',
  'username',
  'region',
  'paused',
  'worker_id',
  'generation',
  'lease_until',
  'activity',
  'checkpoint',
  'application_version',
  'last_action',
  'last_error',
  'inspection_requested_at',
  'inspection',
  'personality',
  'created_at',
  'updated_at',
] as const;

export type { PopulationReadDb } from './population-rows';
export type PopulationReadPorts = Pick<SyntheticPopulationPorts, 'clock'>;

export class SyntheticPopulationReads {
  constructor(
    private readonly reader: PopulationReadDb,
    private readonly readPorts: PopulationReadPorts
  ) {}

  async config(): Promise<SyntheticPopulationConfig> {
    const rows = await selectRows(
      this.reader,
      sql<QueryRow>`SELECT value, revision FROM population_config WHERE id = ${'default'} AND deleted_at IS NULL`,
      configRowSchema
    );
    const row = rows[0];
    return row === undefined
      ? { ...DEFAULT_SYNTHETIC_POPULATION_CONFIG }
      : syntheticPopulationConfigSchema.parse({
          ...syntheticPopulationConfigSchema.parse(jsonValue(row.value)),
          revision: row.revision,
        });
  }

  async users(): Promise<UserRecord[]> {
    return selectRows(
      this.reader,
      sql<QueryRow>`SELECT ${idents(USER_COLUMNS)} FROM population_users WHERE deleted_at IS NULL ORDER BY username, id LIMIT 1000`,
      userRowSchema
    );
  }

  async user(id: string): Promise<UserRecord | null> {
    const rows = await selectRows(
      this.reader,
      sql<QueryRow>`SELECT ${idents(USER_COLUMNS)} FROM population_users WHERE id = ${id} AND deleted_at IS NULL`,
      userRowSchema
    );
    return rows[0] ?? null;
  }

  async counts() {
    const now = isoAt(this.readPorts.clock.now());
    const rows = await selectRows(
      this.reader,
      sql<QueryRow>`SELECT activity, region, COUNT(*) AS count FROM population_users WHERE worker_id IS NOT NULL AND lease_until > ${now} AND deleted_at IS NULL GROUP BY activity, region`,
      activityCountRowSchema
    );
    const count = (activity: string) =>
      rows
        .filter((row) => row.activity === activity)
        .reduce((sum, row) => sum + row.count, 0);
    return {
      online: rows.reduce((sum, row) => sum + row.count, 0),
      playing: count('playing'),
      matchmaking: count('matchmaking'),
      recovering: count('recovering'),
      groups: rows,
    };
  }

  async workerAssignments() {
    const now = isoAt(this.readPorts.clock.now());
    return selectRows(
      this.reader,
      sql<QueryRow>`SELECT worker_id, COUNT(*) AS count FROM population_users WHERE worker_id IS NOT NULL AND lease_until > ${now} AND deleted_at IS NULL GROUP BY worker_id`,
      workerCountRowSchema
    );
  }

  async workers(): Promise<WorkerRecord[]> {
    return selectRows(
      this.reader,
      sql<QueryRow>`SELECT id, application_version, capacity, draining, heartbeat_at, memory_bytes, cpu_milliseconds, lease_failures FROM population_workers WHERE heartbeat_at >= ${EPOCH_ISO} AND deleted_at IS NULL ORDER BY heartbeat_at DESC LIMIT 1000`,
      workerRowSchema
    );
  }

  async events(userId: string | null): Promise<EventRecord[]> {
    const query =
      userId === null
        ? sql<QueryRow>`SELECT id, user_id, worker_id, generation, application_version, correlation_id, event, context, created_at FROM population_events WHERE created_at >= ${EPOCH_ISO} AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 100`
        : sql<QueryRow>`SELECT id, user_id, worker_id, generation, application_version, correlation_id, event, context, created_at FROM population_events WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 100`;
    return selectRows(this.reader, query, eventRowSchema);
  }

  async eventRecorded(correlationId: string, name: string): Promise<boolean> {
    const rows = await selectRows(
      this.reader,
      sql<QueryRow>`SELECT id FROM population_events WHERE correlation_id = ${correlationId} AND event = ${name} AND deleted_at IS NULL LIMIT 1`,
      idRowSchema
    );
    return rows.length > 0;
  }

  async decisions(userId: string): Promise<EventRecord[]> {
    return selectRows(
      this.reader,
      sql<QueryRow>`SELECT id, user_id, worker_id, generation, application_version, correlation_id, event, context, created_at FROM population_events WHERE user_id = ${userId} AND event = ${'DecisionSelected'} AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 100`,
      eventRowSchema
    );
  }
}
