import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { join, type Sql } from '@pkgs/sql-root-shared-ts/sql';
import type { MutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  listUnackedWriteRejections,
  type MutationFeedback,
  type MutationFeedbackScope,
  mutationStatus,
  pendingMutationCount,
} from './mutation-status';
import type { SyncEngine, WatchSubscription } from './sync-engine-port';

export type WriteRefusal = {
  readonly mutationId: string;
  readonly mutationName: string | null;
  readonly code: string;
  readonly message: string;
  readonly meta: string | null;
};

type Watch = <T extends Record<string, unknown>>(
  query: Sql<T>
) => WatchSubscription<readonly T[]>;

function surfacedElsewhere(registry: MutationRegistry): readonly string[] {
  return Object.values(registry)
    .filter((m) => m.pendingUx === 'pending' || m.pendingUx === 'local')
    .map((m) => m.name)
    .sort();
}

export function watchUnheardRefusals(
  watch: Watch,
  clientId: string,
  registry: MutationRegistry
): WatchSubscription<readonly WriteRefusal[]> {
  const told = surfacedElsewhere(registry);
  const unheard =
    told.length === 0
      ? sql`1 = 1`
      : sql`(m.name IS NULL OR m.name NOT IN (${join(told.map((name) => sql`${name}`))}))`;
  return watch(sql<WriteRefusal>`
    SELECT r.mutation_id AS "mutationId", m.name AS "mutationName",
      r.code AS code, r.message AS message, r.meta AS meta
    FROM sync_engine_write_rejections AS r
    LEFT JOIN sync_engine_mutations AS m
      ON m.id = r.mutation_id AND m.client_id = r.client_id
    WHERE r.client_id = ${clientId}
      AND r.acknowledged = ${0}
      AND r.deleted_at IS NULL
      AND ${unheard}
    ORDER BY r.created_at ASC, r.mutation_id ASC
  `);
}

export type WriteOutcomeReads = Pick<
  SyncEngine,
  | 'mutationOutcome'
  | 'mutationFeedback'
  | 'listRejections'
  | 'unheardRefusals'
  | 'pendingMutationCount'
>;

export function writeOutcomeReads(args: {
  readonly db: SqlClient;
  readonly watch: Watch;
  readonly clientId: () => string;
  readonly registry: MutationRegistry;
}): WriteOutcomeReads {
  return {
    mutationOutcome: (mutationId) => mutationStatus(args.db, mutationId),
    mutationFeedback: (mutationName, scope) =>
      watchMutationFeedback(args.watch, args.clientId(), mutationName, scope),
    listRejections: () => listUnackedWriteRejections(args.db, args.clientId()),
    unheardRefusals: () =>
      watchUnheardRefusals(args.watch, args.clientId(), args.registry),
    pendingMutationCount: () => pendingMutationCount(args.db, args.clientId()),
  };
}

export function watchMutationFeedback(
  watch: SyncEngine['watch'],
  clientId: string,
  mutationName: string,
  scope: MutationFeedbackScope = {}
): WatchSubscription<readonly MutationFeedback[]> {
  const fields = Object.entries(scope).map(([key, value]) => {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key))
      throw new Error('Mutation feedback scope must name an argument field');
    return sql`json_extract(args, ${`$.${key}`}) = ${value}`;
  });
  const matches = fields.length === 0 ? sql`1 = 1` : join(fields, ' AND ');
  return watch(sql<MutationFeedback>`
    SELECT m.id AS "mutationId",
      CASE WHEN m.deleted_at IS NULL THEN 'pending'
        WHEN r.id IS NOT NULL THEN 'rejected' ELSE 'confirmed' END AS status,
      r.id AS "rejectionId", r.code, r.message
    FROM (
      SELECT id, client_id, deleted_at
      FROM sync_engine_mutations
      WHERE client_id = ${clientId} AND name = ${mutationName}
        AND ${matches}
      ORDER BY seq DESC
      LIMIT 1
    ) AS m
    LEFT JOIN sync_engine_write_rejections AS r
      ON r.mutation_id = m.id AND r.client_id = m.client_id
      AND r.deleted_at IS NULL
    WHERE r.id IS NULL OR r.acknowledged = ${0}
  `);
}
