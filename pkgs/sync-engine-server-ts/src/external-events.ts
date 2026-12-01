import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type {
  ExternalEventHandler,
  ExternalEventOutcome,
} from '@pkgs/sync-engine-results-shared-ts/external-event';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

export const MAX_EXTERNAL_EVENT_BYTES = 64 * 1024;
export const MAX_EXTERNAL_EVENT_ATTEMPTS = 12;
const EXTERNAL_EVENT_LEASE_MS = 60_000;
const EXTERNAL_EVENT_BACKOFF_MS: readonly number[] = [
  1_000, 5_000, 30_000, 120_000, 600_000,
];

export type ExternalEventInput = {
  readonly source: string;
  readonly eventId: string;
  readonly orderKey: string | null;
  readonly payload: string;
};

export type RecordedEvent = 'recorded' | 'duplicate' | 'too_large';

export type ExternalEventsDeps = {
  readonly db: SqlClient;
  readonly now: () => number;
  readonly createId: CreateId;
};

const iso = (ms: number): string => new Date(ms).toISOString();

export async function recordExternalEvent(
  deps: ExternalEventsDeps,
  input: ExternalEventInput
): Promise<RecordedEvent> {
  if (
    new TextEncoder().encode(input.payload).byteLength >
    MAX_EXTERNAL_EVENT_BYTES
  )
    return 'too_large';
  const at = iso(deps.now());
  const inserted = await deps.db.query(sql<{ id: string }>`
    INSERT INTO sync_engine_external_events (
      id, source, event_id, order_key, payload, status, attempts,
      next_attempt_at, created_at, updated_at, deleted_at
    ) VALUES (
      ${deps.createId()}, ${input.source}, ${input.eventId}, ${input.orderKey},
      ${input.payload}, ${'received'}, ${0}, ${at}, ${at}, ${at}, ${null}
    )
    ON CONFLICT (source, event_id) DO NOTHING
    RETURNING id
  `);
  return inserted.length > 0 ? 'recorded' : 'duplicate';
}

type EventRow = {
  readonly id: string;
  readonly source: string;
  readonly event_id: string;
  readonly order_key: string | null;
  readonly payload: string;
  readonly attempts: number;
};

async function claimEvents(
  deps: ExternalEventsDeps,
  source: string,
  limit: number
): Promise<readonly EventRow[]> {
  const nowIso = iso(deps.now());
  return deps.db.query(sql<EventRow>`
    UPDATE sync_engine_external_events
    SET lease_until = ${iso(deps.now() + EXTERNAL_EVENT_LEASE_MS)},
        attempts = attempts + 1, updated_at = ${nowIso}
    WHERE id IN (
      SELECT id FROM sync_engine_external_events
      WHERE source = ${source} AND status = ${'received'}
        AND next_attempt_at <= ${nowIso}
        AND (lease_until IS NULL OR lease_until <= ${nowIso})
        AND deleted_at IS NULL
      ORDER BY next_attempt_at ASC, id ASC
      LIMIT ${limit}
    )
    AND status = ${'received'}
    AND (lease_until IS NULL OR lease_until <= ${nowIso})
    RETURNING id, source, event_id, order_key, payload, attempts
  `);
}

async function settleEvent(
  deps: ExternalEventsDeps,
  row: EventRow,
  outcome: ExternalEventOutcome | Error
): Promise<void> {
  const at = iso(deps.now());
  const retriable = outcome instanceof Error || outcome.kind === 'defer';
  if (!retriable) {
    await deps.db.run(sql`
      UPDATE sync_engine_external_events
      SET status = ${'processed'}, processed_at = ${at}, lease_until = ${null}, updated_at = ${at}
      WHERE id = ${row.id}
    `);
    return;
  }
  if (row.attempts >= MAX_EXTERNAL_EVENT_ATTEMPTS) {
    await deps.db.run(sql`
      UPDATE sync_engine_external_events
      SET status = ${'abandoned'}, lease_until = ${null}, updated_at = ${at}
      WHERE id = ${row.id}
    `);
    return;
  }
  const delay =
    outcome instanceof Error
      ? (EXTERNAL_EVENT_BACKOFF_MS[
          Math.min(row.attempts, EXTERNAL_EVENT_BACKOFF_MS.length) - 1
        ] ?? 1_000)
      : (outcome as { retryAfterMs: number }).retryAfterMs;
  await deps.db.run(sql`
    UPDATE sync_engine_external_events
    SET lease_until = ${null}, next_attempt_at = ${iso(deps.now() + delay)},
        last_error = ${outcome instanceof Error ? outcome.message.slice(0, 500) : null},
        updated_at = ${at}
    WHERE id = ${row.id}
  `);
}

export async function processExternalEvents(
  deps: ExternalEventsDeps,
  source: string,
  handler: ExternalEventHandler,
  limit = 16
): Promise<{ readonly processed: number }> {
  const claimed = await claimEvents(deps, source, limit);
  let processed = 0;
  for (const row of claimed) {
    let outcome: ExternalEventOutcome | Error;
    try {
      outcome = await handler({
        source: row.source,
        eventId: row.event_id,
        orderKey: row.order_key,
        payload: row.payload,
        attempts: Number(row.attempts),
      });
    } catch (error) {
      outcome = error instanceof Error ? error : new Error(String(error));
    }
    await settleEvent(
      deps,
      { ...row, attempts: Number(row.attempts) },
      outcome
    );
    if (!(outcome instanceof Error) && outcome.kind === 'done') processed += 1;
  }
  return { processed };
}
