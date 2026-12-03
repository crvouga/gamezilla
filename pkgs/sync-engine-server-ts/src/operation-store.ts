import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import type {
  OperationAction,
  OperationStatus,
} from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { BLOCKING_OPERATION_STATUSES } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';

export type OperationIdentity = {
  readonly actorId: string;
  readonly accountId: string | null;
  readonly deviceId: string;
  readonly isAnon: boolean;
  readonly clientId: string;
};

export type OperationRow = {
  readonly id: string;
  readonly mutation_id: string;
  readonly name: string;
  readonly actor_id: string;
  readonly account_id: string | null;
  readonly device_id: string;
  readonly is_anon: number | boolean;
  readonly client_id: string;
  readonly args: string;
  readonly args_hash: string;
  readonly serial_key: string | null;
  readonly status: OperationStatus;
  readonly attempts: number;
  readonly next_attempt_at: string | null;
  readonly lease_owner: string | null;
  readonly lease_until: string | null;
  readonly expires_at: string;
  readonly accepted_at: string;
  readonly completed_at: string | null;
  readonly reason: string | null;
  readonly result: string | null;
  readonly action: string | null;
  readonly action_expires_at: string | null;
  readonly action_device_id: string | null;
  readonly error_code: string | null;
  readonly error_message: string | null;
};

export type AcceptedOperation = {
  readonly mutationId: string;
  readonly name: string;
  readonly identity: OperationIdentity;
  readonly args: string;
  readonly argsHash: string;
  readonly serialKey: string | null;
  readonly acceptedAtMs: number;
  readonly expiresAtMs: number;
};

const iso = (ms: number): string => new Date(ms).toISOString();

export async function insertOperation(
  tx: Pick<SqlTx, 'run'>,
  createId: CreateId,
  operation: AcceptedOperation
): Promise<void> {
  const acceptedAt = iso(operation.acceptedAtMs);
  await tx.run(sql`
    INSERT INTO sync_engine_operations (
      id, mutation_id, name, actor_id, account_id, device_id, is_anon, client_id,
      args, args_hash, serial_key, status, attempts, next_attempt_at,
      expires_at, accepted_at, created_at, updated_at, deleted_at
    ) VALUES (
      ${createId()}, ${operation.mutationId}, ${operation.name},
      ${operation.identity.actorId}, ${operation.identity.accountId},
      ${operation.identity.deviceId}, ${operation.identity.isAnon ? 1 : 0},
      ${operation.identity.clientId}, ${operation.args}, ${operation.argsHash},
      ${operation.serialKey}, ${'accepted'}, ${0}, ${acceptedAt},
      ${iso(operation.expiresAtMs)}, ${acceptedAt}, ${acceptedAt}, ${acceptedAt},
      ${null}
    )
    ON CONFLICT (mutation_id) DO NOTHING
  `);
}

export async function readOperation(
  db: Pick<SqlClient, 'query'>,
  mutationId: string
): Promise<OperationRow | undefined> {
  const rows = await db.query(sql<OperationRow>`
    SELECT * FROM sync_engine_operations
    WHERE mutation_id = ${mutationId} AND deleted_at IS NULL
    LIMIT 1
  `);
  return rows[0];
}

const blocking = join(
  BLOCKING_OPERATION_STATUSES.map((status) => sql`${status}`)
);

function eligible(nowIso: string) {
  return sql`(
    (o.status IN (${'accepted'}, ${'retrying'}) AND o.next_attempt_at <= ${nowIso})
    OR (o.status = ${'running'} AND o.lease_until <= ${nowIso})
  )`;
}

function notBehindEarlierOperation() {
  return sql`NOT EXISTS (
    SELECT 1 FROM sync_engine_operations e
    WHERE o.serial_key IS NOT NULL
      AND e.serial_key = o.serial_key
      AND e.id <> o.id
      AND e.deleted_at IS NULL
      AND e.status IN (${blocking})
      AND (e.accepted_at < o.accepted_at
        OR (e.accepted_at = o.accepted_at AND e.id < o.id))
  )`;
}

export async function claimDueOperations(
  db: SqlClient,
  claim: {
    readonly nowMs: number;
    readonly token: string;
    readonly leaseMs: number;
    readonly limit: number;
  }
): Promise<readonly OperationRow[]> {
  const nowIso = iso(claim.nowMs);
  return db.transaction(async (tx) =>
    tx.query(sql<OperationRow>`
      UPDATE sync_engine_operations
      SET status = ${'running'}, lease_owner = ${claim.token},
          lease_until = ${iso(claim.nowMs + claim.leaseMs)},
          attempts = attempts + 1, updated_at = ${nowIso}
      WHERE id IN (
        SELECT o.id FROM sync_engine_operations o
        WHERE o.deleted_at IS NULL
          AND ${eligible(nowIso)}
          AND ${notBehindEarlierOperation()}
        ORDER BY o.accepted_at ASC, o.id ASC
        LIMIT ${claim.limit}
      )
      AND deleted_at IS NULL
      AND (
        (status IN (${'accepted'}, ${'retrying'}) AND next_attempt_at <= ${nowIso})
        OR (status = ${'running'} AND lease_until <= ${nowIso})
      )
      RETURNING *
    `)
  );
}

export type OperationFinish =
  | { readonly kind: 'succeeded'; readonly result: string }
  | {
      readonly kind: 'needs_action';
      readonly result: string;
      readonly action: OperationAction;
      readonly deviceId: string | null;
    }
  | {
      readonly kind: 'rejected';
      readonly code: string;
      readonly message: string;
    }
  | { readonly kind: 'unresolved'; readonly reason: string }
  | { readonly kind: 'continuing' }
  | {
      readonly kind: 'retrying';
      readonly reason: string;
      readonly retryAtMs: number;
    };

export async function finishOperation(
  db: Pick<SqlClient, 'query'>,
  fence: {
    readonly mutationId: string;
    readonly token: string;
    readonly nowMs: number;
  },
  finish: OperationFinish
): Promise<boolean> {
  const nowIso = iso(fence.nowMs);
  const patch = finishPatch(finish, nowIso);
  const rows = await db.query(sql<{ id: string }>`
    UPDATE sync_engine_operations
    SET ${patch}, lease_owner = ${null}, lease_until = ${null}, updated_at = ${nowIso}
    WHERE mutation_id = ${fence.mutationId}
      AND lease_owner = ${fence.token}
      AND status = ${'running'}
    RETURNING id
  `);
  return rows.length > 0;
}

function finishPatch(finish: OperationFinish, nowIso: string) {
  switch (finish.kind) {
    case 'succeeded':
      return sql`status = ${'succeeded'}, result = ${finish.result}, completed_at = ${nowIso}`;
    case 'needs_action':
      return sql`status = ${'needs_action'}, result = ${finish.result},
        action = ${finish.action.url}, action_expires_at = ${iso(finish.action.expiresAtMs)},
        action_device_id = ${finish.deviceId}, completed_at = ${nowIso}`;
    case 'rejected':
      return sql`status = ${'rejected'}, error_code = ${finish.code},
        error_message = ${finish.message}, completed_at = ${nowIso}`;
    case 'unresolved':
      return sql`status = ${'unresolved'}, reason = ${finish.reason}`;
    case 'continuing':
      return sql`status = ${'retrying'}, reason = ${'continuing'},
        next_attempt_at = ${nowIso}, attempts = attempts - 1`;
    case 'retrying':
      return sql`status = ${'retrying'}, reason = ${finish.reason},
        next_attempt_at = ${iso(finish.retryAtMs)}`;
  }
}

export type StepRow = {
  readonly mutation_id: string;
  readonly step_key: string;
  readonly status: 'started' | 'done';
  readonly attempts: number;
  readonly started_at: string;
  readonly result: string | null;
};

export async function readStep(
  db: Pick<SqlClient, 'query'>,
  mutationId: string,
  stepKey: string
): Promise<StepRow | undefined> {
  const rows = await db.query(sql<StepRow>`
    SELECT mutation_id, step_key, status, attempts, started_at, result
    FROM sync_engine_operation_steps
    WHERE mutation_id = ${mutationId} AND step_key = ${stepKey}
      AND deleted_at IS NULL
    LIMIT 1
  `);
  return rows[0];
}

export async function countSteps(
  db: Pick<SqlClient, 'query'>,
  mutationId: string
): Promise<number> {
  const rows = await db.query(sql<{ n: number | string }>`
    SELECT COUNT(*) AS n FROM sync_engine_operation_steps
    WHERE mutation_id = ${mutationId} AND deleted_at IS NULL
  `);
  return Number(rows[0]?.n ?? 0);
}

export async function startStep(
  db: Pick<SqlClient, 'run'>,
  step: {
    readonly id: string;
    readonly mutationId: string;
    readonly stepKey: string;
    readonly idempotencyKey: string;
    readonly nowMs: number;
  }
): Promise<void> {
  const at = iso(step.nowMs);
  await db.run(sql`
    INSERT INTO sync_engine_operation_steps (
      id, mutation_id, step_key, idempotency_key, status, attempts,
      started_at, created_at, updated_at, deleted_at
    ) VALUES (
      ${step.id}, ${step.mutationId}, ${step.stepKey}, ${step.idempotencyKey},
      ${'started'}, ${1}, ${at}, ${at}, ${at}, ${null}
    )
    ON CONFLICT (mutation_id, step_key) DO UPDATE
    SET attempts = sync_engine_operation_steps.attempts + 1, updated_at = ${at}
  `);
}

export async function completeStep(
  db: Pick<SqlClient, 'run'>,
  step: {
    readonly mutationId: string;
    readonly stepKey: string;
    readonly result: string;
    readonly nowMs: number;
  }
): Promise<void> {
  const at = iso(step.nowMs);
  await db.run(sql`
    UPDATE sync_engine_operation_steps
    SET status = ${'done'}, result = ${step.result}, completed_at = ${at}, updated_at = ${at}
    WHERE mutation_id = ${step.mutationId} AND step_key = ${step.stepKey}
  `);
}

export async function clearStartedStep(
  db: Pick<SqlClient, 'run'>,
  mutationId: string,
  stepKey: string
): Promise<void> {
  await db.run(sql`
    DELETE FROM sync_engine_operation_steps
    WHERE mutation_id = ${mutationId} AND step_key = ${stepKey}
      AND status = ${'started'}
  `);
}

export async function scrubExpiredActions(
  db: Pick<SqlClient, 'run'>,
  nowMs: number
): Promise<void> {
  const nowIso = iso(nowMs);
  await db.run(sql`
    UPDATE sync_engine_operations
    SET action = ${null}, updated_at = ${nowIso}
    WHERE action IS NOT NULL AND action_expires_at <= ${nowIso}
  `);
}

export async function pruneOperations(
  db: Pick<SqlClient, 'run'>,
  olderThanMs: number,
  nowMs: number
): Promise<void> {
  const cutoff = iso(nowMs - olderThanMs);
  const settled = sql`status IN (${'succeeded'}, ${'rejected'}, ${'needs_action'})
    AND completed_at < ${cutoff}`;
  await db.run(sql`
    DELETE FROM sync_engine_operation_steps
    WHERE mutation_id IN (
      SELECT mutation_id FROM sync_engine_operations WHERE ${settled}
    )
  `);
  await db.run(sql`DELETE FROM sync_engine_operations WHERE ${settled}`);
}
