import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import type {
  OperationAction,
  OperationWire,
} from '@pkgs/sync-engine-results-shared-ts/operation-outcome';
import { operationOutcomeQuery } from '@pkgs/sync-engine-results-shared-ts/operation-query';
import type { ResultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { resultRunnerRegistry } from '@pkgs/sync-engine-results-shared-ts/result-runner';
import { SYNC_ENGINE_OPERATIONS } from '@pkgs/sync-engine-shared-ts/tables';
import { implementQuery } from './implement-query';
import { notifyChannels } from './notify-channels';
import type { OperationRow } from './operation-store';

function parsedResult(row: OperationRow): unknown {
  return row.result === null ? null : (JSON.parse(row.result) as unknown);
}

type ActionView = {
  readonly action: OperationAction | null;
  readonly reason: string | null;
};

function visibleAction(
  row: OperationRow,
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
  row: OperationRow,
  viewer: { readonly deviceId: string },
  nowMs: number
): OperationWire {
  const view = visibleAction(row, viewer, nowMs);
  return {
    status: row.status,
    attempts: Number(row.attempts),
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
    return operationWireOf(
      rows[0] as unknown as OperationRow,
      env,
      env.now().getTime()
    );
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
      topics: [`user:${notice.actorId}` as Topic],
      tables: [SYNC_ENGINE_OPERATIONS],
      label: 'operation',
      now: deps.now,
    });
}
