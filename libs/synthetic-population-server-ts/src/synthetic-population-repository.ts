import {
  type Checkpoint,
  checkpointSchema,
  DEFAULT_SYNTHETIC_POPULATION_CONFIG,
  type SyntheticPopulationConfig,
  syntheticPopulationConfigSchema,
} from '@libs/synthetic-population-shared-ts/config';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import type {
  ConfigurationRecord,
  EventRecord,
  SyntheticPopulationPorts,
  UserRecord,
  WorkerRecord,
} from './records';
import { isoAt, jsonValue, personaOf } from './records';

export const USER_COLUMNS =
  'id, account_id, username, region, paused, worker_id, generation, lease_until, activity, checkpoint, application_version, last_action, last_error, inspection_requested_at, inspection, personality, created_at, updated_at';

export type StoredUserRecord = Omit<UserRecord, 'persona'> & {
  personality: unknown;
};

export class SyntheticPopulationRepository {
  constructor(
    private readonly tx: SqlTx,
    private readonly ports: SyntheticPopulationPorts
  ) {}

  async config(): Promise<SyntheticPopulationConfig> {
    const rows = await this.tx.query(
      sql<ConfigurationRecord>`SELECT value, revision FROM population_config WHERE id = ${'default'} AND deleted_at IS NULL`
    );
    const row = rows[0];
    return row === undefined
      ? { ...DEFAULT_SYNTHETIC_POPULATION_CONFIG }
      : syntheticPopulationConfigSchema.parse({
          ...syntheticPopulationConfigSchema.parse(jsonValue(row.value)),
          revision: row.revision,
        });
  }

  async initialize(): Promise<void> {
    const now = isoAt(this.ports.clock.now());
    await this.tx.run(
      sql`INSERT INTO population_config (id, created_at, updated_at, value, revision) VALUES (${'default'}, ${now}, ${now}, ${JSON.stringify(DEFAULT_SYNTHETIC_POPULATION_CONFIG)}, 0) ON CONFLICT (id) DO NOTHING`
    );
  }

  async users(): Promise<UserRecord[]> {
    const rows = await this.tx.query(
      sql<StoredUserRecord>`SELECT ${raw(USER_COLUMNS)} FROM population_users WHERE deleted_at IS NULL ORDER BY username LIMIT 1000`
    );
    return rows.map(normalizeUser);
  }

  async user(id: string): Promise<UserRecord | null> {
    const rows = await this.tx.query(
      sql<StoredUserRecord>`SELECT ${raw(USER_COLUMNS)} FROM population_users WHERE id = ${id} AND deleted_at IS NULL`
    );
    return rows[0] === undefined ? null : normalizeUser(rows[0]);
  }

  async counts() {
    const now = isoAt(this.ports.clock.now());
    const rows = await this.tx.query(
      sql<{
        activity: string;
        region: string;
        count: number;
      }>`SELECT activity, region, COUNT(*) AS count FROM population_users WHERE worker_id IS NOT NULL AND lease_until > ${now} AND deleted_at IS NULL GROUP BY activity, region`
    );
    const count = (activity: string) =>
      rows
        .filter((row) => row.activity === activity)
        .reduce((sum, row) => sum + Number(row.count), 0);
    return {
      online: rows.reduce((sum, row) => sum + Number(row.count), 0),
      playing: count('playing'),
      matchmaking: count('matchmaking'),
      recovering: count('recovering'),
      groups: rows.map((row) => ({ ...row, count: Number(row.count) })),
    };
  }

  async workerAssignments() {
    const now = isoAt(this.ports.clock.now());
    const rows = await this.tx.query(
      sql<{
        worker_id: string;
        count: number;
      }>`SELECT worker_id, COUNT(*) AS count FROM population_users WHERE worker_id IS NOT NULL AND lease_until > ${now} AND deleted_at IS NULL GROUP BY worker_id`
    );
    return rows.map((row) => ({ ...row, count: Number(row.count) }));
  }

  async workers(): Promise<WorkerRecord[]> {
    const rows = await this.tx.query(
      sql<WorkerRecord>`SELECT id, application_version, capacity, draining, heartbeat_at, memory_bytes, cpu_milliseconds, lease_failures FROM population_workers WHERE deleted_at IS NULL ORDER BY heartbeat_at DESC LIMIT 1000`
    );
    return rows.map((row) => ({ ...row, draining: Boolean(row.draining) }));
  }

  async events(userId: string | null): Promise<EventRecord[]> {
    const rows =
      userId === null
        ? await this.tx.query(
            sql<EventRecord>`SELECT id, user_id, worker_id, generation, application_version, correlation_id, event, context, created_at FROM population_events WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 100`
          )
        : await this.tx.query(
            sql<EventRecord>`SELECT id, user_id, worker_id, generation, application_version, correlation_id, event, context, created_at FROM population_events WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 100`
          );
    return rows.map((row) => ({ ...row, context: jsonValue(row.context) }));
  }

  async event(input: EventInput): Promise<void> {
    const now = isoAt(this.ports.clock.now());
    const id = this.ports.createId();
    const correlationId =
      input.correlationId ?? input.userId ?? this.ports.createId();
    await this.tx.run(
      sql`INSERT INTO population_events (id, created_at, updated_at, user_id, worker_id, generation, application_version, correlation_id, event, context) VALUES (${id}, ${now}, ${now}, ${input.userId ?? null}, ${input.workerId ?? null}, ${input.generation ?? 0}, ${input.version ?? null}, ${correlationId}, ${input.name}, ${JSON.stringify(input.context ?? {})})`
    );
    logEvent(this.ports, input);
  }
}

type EventInput = {
  userId?: string;
  workerId?: string;
  generation?: number;
  version?: string;
  name: string;
  context?: Record<string, unknown>;
  correlationId?: string;
};

function logEvent(ports: SyntheticPopulationPorts, input: EventInput): void {
  createLogger({
    name: 'synthetic-population',
    now: ports.clock.now,
  }).info(input.name, {
    userId: input.userId ?? null,
    workerId: input.workerId ?? null,
    generation: input.generation ?? 0,
    version: input.version ?? null,
    correlationId: input.correlationId ?? input.userId ?? null,
    action: input.context?.['action'] ?? null,
    outcome: input.context?.['outcome'] ?? null,
  });
}

function checkpointOf(value: unknown): Checkpoint | null {
  const parsed = checkpointSchema.nullable().safeParse(jsonValue(value));
  return parsed.success ? parsed.data : null;
}

export function normalizeUser(stored: StoredUserRecord): UserRecord {
  const { personality, ...row } = stored;
  return {
    ...row,
    persona: personaOf(personality),
    paused: Boolean(row.paused),
    checkpoint: checkpointOf(row.checkpoint),
    inspection: jsonValue(row.inspection),
  };
}
