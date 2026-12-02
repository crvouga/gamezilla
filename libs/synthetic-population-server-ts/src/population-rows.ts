import { checkpointSchema } from '@libs/synthetic-population-shared-ts/config';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';
import type { EventRecord, UserRecord, WorkerRecord } from './records';
import { jsonValue, personaOf } from './records';

export type PopulationReadDb = {
  readonly query: (query: Sql<QueryRow>) => Promise<QueryRow[]>;
};

const instant = z
  .union([z.string(), z.date()])
  .transform((value) => (value instanceof Date ? value.toISOString() : value));

const flag = z
  .union([z.boolean(), z.number()])
  .transform((value) => Boolean(value));

const count = z.coerce.number();

function checkpointOf(value: unknown): UserRecord['checkpoint'] {
  const parsed = checkpointSchema.nullable().safeParse(jsonValue(value));
  return parsed.success ? parsed.data : null;
}

export const userRowSchema: z.ZodType<UserRecord> = z
  .object({
    id: z.string(),
    account_id: z.string().nullable(),
    username: z.string(),
    region: z.string(),
    paused: flag,
    worker_id: z.string().nullable(),
    generation: z.number(),
    lease_until: instant.nullable(),
    activity: z.string(),
    checkpoint: z.unknown(),
    application_version: z.string().nullable(),
    last_action: z.string().nullable(),
    last_error: z.string().nullable(),
    inspection_requested_at: instant.nullable(),
    inspection: z.unknown(),
    personality: z.unknown(),
    created_at: instant,
    updated_at: instant,
  })
  .transform(({ personality, checkpoint, inspection, ...row }) => ({
    ...row,
    persona: personaOf(personality),
    checkpoint: checkpointOf(checkpoint),
    inspection: jsonValue(inspection),
  }));

export const workerRowSchema: z.ZodType<WorkerRecord> = z.object({
  id: z.string(),
  application_version: z.string(),
  capacity: z.number(),
  draining: flag,
  heartbeat_at: instant,
  memory_bytes: z.number().nullable(),
  cpu_milliseconds: z.number().nullable(),
  lease_failures: z.number(),
});

export const eventRowSchema: z.ZodType<EventRecord> = z
  .object({
    id: z.string(),
    user_id: z.string().nullable(),
    worker_id: z.string().nullable(),
    generation: z.number(),
    application_version: z.string().nullable(),
    correlation_id: z.string(),
    event: z.string(),
    context: z.unknown(),
    created_at: instant,
  })
  .transform((row) => ({ ...row, context: jsonValue(row.context) }));

export const configRowSchema = z.object({
  value: z.unknown(),
  revision: z.number(),
});

export const activityCountRowSchema = z.object({
  activity: z.string(),
  region: z.string(),
  count,
});

export const workerCountRowSchema = z.object({
  worker_id: z.string(),
  count,
});

export const idRowSchema = z.object({ id: z.string() });

export async function selectRows<T>(
  db: PopulationReadDb,
  query: Sql<QueryRow>,
  schema: z.ZodType<T>
): Promise<T[]> {
  const rows = await db.query(query);
  return rows.map((row) => schema.parse(row));
}
