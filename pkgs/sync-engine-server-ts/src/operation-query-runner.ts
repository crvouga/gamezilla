import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type {
  OperationAction,
  OperationWire,
} from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { isOperationStatus } from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { operationOutcomeQuery } from '@pkgs/sync-engine-results-shared-ts/operation-query';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { resultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { SYNC_ENGINE_OPERATIONS } from '@pkgs/sync-engine-shared-ts/tables';
import type { QueryRow } from '@pkgs/sync-engine-shared-ts/v2';
import { implementQuery } from './implement-query';
import { notifyChannels } from './notify-channels';
import type { OperationRow } from './operation-store';

type OutcomeRow = Pick<
  OperationRow,
  | 'status'
  | 'attempts'
  | 'accepted_at'
  | 'next_attempt_at'
  | 'completed_at'
  | 'reason'
  | 'result'
  | 'action'
  | 'action_expires_at'
  | 'action_device_id'
  | 'error_code'
  | 'error_message'
>;

function textOrNull(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === 'string' ? value : undefined;
}

function timestampOrNull(value: unknown): string | null | undefined {
  return value instanceof Date ? value.toISOString() : textOrNull(value);
}

function timingColumnsOf(
  row: QueryRow
): Pick<
  OutcomeRow,
  'next_attempt_at' | 'completed_at' | 'reason' | 'result'
> | null {
  const next_attempt_at = timestampOrNull(row['next_attempt_at']);
  const completed_at = timestampOrNull(row['completed_at']);
  const reason = textOrNull(row['reason']);
  const result = textOrNull(row['result']);
  if (
    next_attempt_at === undefined ||
    completed_at === undefined ||
    reason === undefined ||
    result === undefined
  )
    return null;
  return { next_attempt_at, completed_at, reason, result };
}

function actionColumnsOf(
  row: QueryRow
): Pick<
  OutcomeRow,
  | 'action'
  | 'action_expires_at'
  | 'action_device_id'
  | 'error_code'
  | 'error_message'
> | null {
  const action = textOrNull(row['action']);
  const action_expires_at = timestampOrNull(row['action_expires_at']);
  const action_device_id = textOrNull(row['action_device_id']);
  const error_code = textOrNull(row['error_code']);
  const error_message = textOrNull(row['error_message']);
  if (
    action === undefined ||
    action_expires_at === undefined ||
    action_device_id === undefined ||
    error_code === undefined ||
    error_message === undefined
  )
    return null;
  return {
    action,
    action_expires_at,
    action_device_id,
    error_code,
    error_message,
  };
}

function outcomeRowOf(row: QueryRow | undefined): OutcomeRow | null {
  if (row === undefined) return null;
  const { status } = row;
  const accepted_at = timestampOrNull(row['accepted_at']);
  const timing = timingColumnsOf(row);
  const action = actionColumnsOf(row);
  if (
    !isOperationStatus(status) ||
    typeof accepted_at !== 'string' ||
    timing === null ||
    action === null
  )
    return null;
  return {
    ...timing,
    ...action,
    status,
    accepted_at,
    attempts: Number(row['attempts']),
  };
}

function parsedResult(row: OutcomeRow): unknown {
  return row.result === null ? null : (JSON.parse(row.result) as unknown);
}

type ActionView = {
  readonly action: OperationAction | null;
  readonly reason: string | null;
};

function visibleAction(
  row: OutcomeRow,
  viewer: { readonly deviceId: string },
  nowMs: number
): ActionView {
  if (row.status !== 'needs_action')
    return { action: null, reason: row.reason };
  const intendedFor = row.action_device_id;
  if (intendedFor !== null && intendedFor !== viewer.deviceId)
    return { action: null, reason: 'audience' };
  if (
    row.action === null ||
    row.action_expires_at === null ||
    nowMs >= Date.parse(row.action_expires_at)
  )
    return { action: null, reason: 'expired' };
  return {
    action: {
      kind: 'open_url',
      url: row.action,
      expiresAtMs: Date.parse(row.action_expires_at),
    },
    reason: null,
  };
}

function operationWireOf(
  row: OutcomeRow,
  viewer: { readonly deviceId: string },
  nowMs: number
): OperationWire {
  const view = visibleAction(row, viewer, nowMs);
  return {
    status: row.status,
    attempts: row.attempts,
    retryAtMs:
      row.status === 'retrying' && row.next_attempt_at !== null
        ? Date.parse(row.next_attempt_at)
        : null,
    reason: view.reason,
    result: parsedResult(row),
    action: view.action,
    code: row.error_code,
    message: row.error_message,
    acceptedAtMs: Date.parse(row.accepted_at),
    completedAtMs:
      row.completed_at === null ? null : Date.parse(row.completed_at),
  };
}

const operationOutcomeImplementation = implementQuery(operationOutcomeQuery, {
  singleStatement: true,
  async authorize({ db, env }, { mutationId }) {
    const rows = await db.query(sql<{ id: string }>`
      SELECT id FROM sync_engine_operations
      WHERE mutation_id = ${mutationId} AND actor_id = ${env.actorId}
        AND deleted_at IS NULL
      LIMIT 1
    `);
    return rows.length > 0;
  },
  async run({ db, env }, { mutationId }) {
    const rows = await db.query(sql<OperationRow>`
      SELECT * FROM sync_engine_operations
      WHERE mutation_id = ${mutationId} AND actor_id = ${env.actorId}
        AND deleted_at IS NULL
      LIMIT 1
    `);
    const row = outcomeRowOf(rows[0]);
    assert.defined(row, 'operation outcome: the operation row is malformed');
    return operationWireOf(row, env, env.now().getTime());
  },
});

export function withFrameworkRunners(
  product: ResultRunnerRegistry
): ResultRunnerRegistry {
  return {
    ...product,
    ...resultRunnerRegistry([operationOutcomeImplementation]),
  };
}

export function operationNotifier(deps: {
  readonly pubsub: PubSub | null;
  readonly db: SqlClient;
  readonly now: () => number;
}): (notice: { readonly actorId: string }) => Promise<void> {
  return (notice) =>
    notifyChannels({
      pubsub: deps.pubsub,
      sql: deps.db,
      topics: [`user:${notice.actorId}`],
      tables: [SYNC_ENGINE_OPERATIONS],
      label: 'operation',
      now: deps.now,
    });
}
