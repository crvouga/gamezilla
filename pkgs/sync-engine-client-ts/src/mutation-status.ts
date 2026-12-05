import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';

export type MutationStatus = 'pending' | 'confirmed' | 'rejected';

export type MutationFeedbackScope = Readonly<Record<string, string>>;

export type MutationFeedback = {
  readonly mutationId: string;
  readonly status: MutationStatus;
  readonly rejectionId: string | null;
  readonly code: string | null;
  readonly message: string | null;
};

export async function mutationStatus(
  db: Pick<SqlClient, 'query'>,
  mutationId: string
): Promise<MutationStatus> {
  return (await mutationVerdict(db, mutationId)).status;
}

export type MutationVerdict =
  | { readonly status: 'pending' | 'confirmed' }
  | {
      readonly status: 'rejected';
      readonly code: string;
      readonly message: string;
      readonly meta?: Readonly<Record<string, unknown>> | undefined;
    };

function isMetaRecord(
  value: unknown
): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function parsedMeta(
  meta: unknown
): Readonly<Record<string, unknown>> | undefined {
  if (meta === null || meta === undefined) return undefined;
  if (isMetaRecord(meta)) return meta;
  if (typeof meta !== 'string') return undefined;
  try {
    const value: unknown = JSON.parse(meta);
    return isMetaRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

type SettlementRow = {
  pending: number;
  rejection_id: string | null;
  optimistic_writes: number | null;
  code: string;
  message: string;
  meta: unknown;
};

export type MutationSettlement = {
  verdict: MutationVerdict;
  needsRepair: boolean;
};

export function mutationSettlementQuery(mutationId: string) {
  return sql<SettlementRow>`
    SELECT (m.id IS NOT NULL AND m.deleted_at IS NULL) AS pending,
      m.optimistic_writes, r.id AS rejection_id, r.code, r.message, r.meta
    FROM (SELECT ${mutationId} AS id) AS choice
    LEFT JOIN sync_engine_mutations m ON m.id = choice.id
    LEFT JOIN sync_engine_write_rejections r ON r.mutation_id = choice.id AND r.deleted_at IS NULL
    LIMIT 1
  `;
}

export function settlementFromRow(
  row: SettlementRow | undefined
): MutationSettlement {
  if (row?.rejection_id == null)
    return {
      verdict: { status: row?.pending ? 'pending' : 'confirmed' },
      needsRepair: false,
    };
  const meta = parsedMeta(row.meta);
  return {
    verdict: {
      status: 'rejected',
      code: row.code,
      message: row.message,
      ...(meta === undefined ? {} : { meta }),
    },
    needsRepair: row.optimistic_writes !== 0,
  };
}

export async function readMutationSettlement(
  db: Pick<SqlClient, 'query'>,
  mutationId: string
): Promise<MutationSettlement> {
  const [row] = await db.query(mutationSettlementQuery(mutationId));
  return settlementFromRow(row);
}

export async function mutationVerdict(
  db: Pick<SqlClient, 'query'>,
  mutationId: string
): Promise<MutationVerdict> {
  return (await readMutationSettlement(db, mutationId)).verdict;
}

export type UnackedWriteRejection = {
  readonly id: string;
  readonly mutationId: string;
  readonly code: string;
  readonly message: string;
  readonly meta: string | null;
};

export async function listUnackedWriteRejections(
  db: Pick<SqlClient, 'query'>,
  clientId: string
): Promise<readonly UnackedWriteRejection[]> {
  return db.query(sql<UnackedWriteRejection>`
    SELECT
      wr.id AS id,
      wr.mutation_id AS "mutationId",
      wr.code AS code,
      wr.message AS message,
      wr.meta AS meta
    FROM sync_engine_write_rejections wr
    WHERE wr.client_id = ${clientId}
      AND wr.acknowledged = ${0}
      AND wr.deleted_at IS NULL
  `);
}

export async function pendingMutationCount(
  db: Pick<SqlClient, 'query'>,
  clientId: string
): Promise<number> {
  const rows = await db.query(sql<{ c: number | string | bigint }>`
    SELECT COUNT(*) AS c FROM sync_engine_mutations
    WHERE client_id = ${clientId}
      AND deleted_at IS NULL
  `);
  return Number(rows[0]?.c ?? 0);
}

type VerdictEngine = {
  readonly db: Pick<SqlClient, 'query'>;
  readonly watch: <T extends Record<string, unknown>>(
    query: Sql<T>
  ) => {
    readonly getSnapshot: () => readonly T[];
    readonly subscribe: (listener: () => void) => () => void;
  };
  readonly refreshQueries: () => Promise<void>;
};

export async function awaitMutationVerdict(
  engine: VerdictEngine,
  mutationId: string
): Promise<MutationVerdict> {
  const { verdict, needsRepair } = await waitForSettlement(engine, mutationId);
  if (needsRepair) await engine.refreshQueries();
  return verdict;
}

async function waitForSettlement(
  engine: Pick<VerdictEngine, 'db' | 'watch'>,
  mutationId: string
): Promise<MutationSettlement> {
  const initial = await readMutationSettlement(engine.db, mutationId);
  if (initial.verdict.status !== 'pending') return initial;
  const watch = engine.watch(mutationSettlementQuery(mutationId));
  const finished = Promise.withResolvers<MutationSettlement>();
  const check = () => {
    const row = watch.getSnapshot()[0];
    if (row === undefined) return;
    const settlement = settlementFromRow(row);
    if (settlement.verdict.status !== 'pending') finished.resolve(settlement);
  };
  const unsubscribe = watch.subscribe(check);
  try {
    check();
    return await finished.promise;
  } finally {
    unsubscribe();
  }
}
