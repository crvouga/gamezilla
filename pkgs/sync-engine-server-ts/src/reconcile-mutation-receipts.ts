import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { REPLAY_LOG_EVENTS } from './replay-mutation';

export const RECEIPT_SETTLE_MS = 5 * 60_000;

export const RECEIPT_CHECK_LIMIT = 1_000;

export const RECEIPT_FIRST_LOOKBACK_MS = 60 * 60_000;

const MARK_ID = 'mutation-receipts';

export type ReceiptProblem = 'lost' | 'duplicated' | 'out_of_order';

export type ReceiptVerdict = {
  readonly mutationId: string;
  readonly problems: readonly ReceiptProblem[];
};

type ReceiptRow = {
  readonly id: string;
  readonly mutation_id: string;
  readonly created_at: string;
  readonly logged: number | string;
  readonly matching: number | string;
  readonly previous_at: string | null;
};

const ms = (value: string) => new Date(value).getTime();

function receiptProblems(row: ReceiptRow): readonly ReceiptProblem[] {
  const problems: ReceiptProblem[] = [];
  if (Number(row.matching) === 0) problems.push('lost');
  if (Number(row.logged) > 1) problems.push('duplicated');
  if (row.previous_at !== null && ms(row.previous_at) > ms(row.created_at))
    problems.push('out_of_order');
  return problems;
}

async function readMark(
  db: Pick<SqlClient, 'query'>
): Promise<{ readonly at: string; readonly id: string } | null> {
  const rows = await db.query(sql<{
    checked_through_at: string;
    checked_through_id: string;
  }>`
    SELECT checked_through_at, checked_through_id FROM sync_engine_receipt_checks
     WHERE id = ${MARK_ID}
  `);
  const row = rows[0];
  return row === undefined
    ? null
    : {
        at: new Date(row.checked_through_at).toISOString(),
        id: row.checked_through_id,
      };
}

function settledReceipts(args: {
  readonly after: { readonly at: string; readonly id: string };
  readonly settledAt: string;
  readonly limit: number;
}) {
  const { persisted, rejected } = REPLAY_LOG_EVENTS;
  return sql<ReceiptRow>`
    WITH settled AS (
      SELECT a.id, a.mutation_id, a.client_id, a.seq, a.status, a.created_at
        FROM sync_engine_mutations_applied a
       WHERE a.deleted_at IS NULL
         AND a.created_at <= ${args.settledAt}
         AND (a.created_at > ${args.after.at}
           OR (a.created_at = ${args.after.at} AND a.id > ${args.after.id}))
       ORDER BY a.created_at, a.id
       LIMIT ${args.limit}
    ),
    event_counts AS (
      SELECT
        e.mutation_id,
        SUM(CASE WHEN e.event_name IN (${persisted}, ${rejected}) THEN 1 ELSE 0 END) AS logged,
        SUM(CASE WHEN e.event_name = ${persisted} THEN 1 ELSE 0 END) AS persisted_count,
        SUM(CASE WHEN e.event_name = ${rejected} THEN 1 ELSE 0 END) AS rejected_count,
        MAX(e.user_id) AS user_id
        FROM sync_engine_observability_events e
       INNER JOIN settled s ON s.mutation_id = e.mutation_id
       GROUP BY e.mutation_id
    ),
    prior_receipts AS (
      SELECT
        a.id AS settled_id,
        b.created_at AS previous_at,
        ROW_NUMBER() OVER (PARTITION BY a.id ORDER BY b.seq DESC) AS rn
        FROM settled a
        INNER JOIN event_counts ec ON ec.mutation_id = a.mutation_id
        INNER JOIN sync_engine_mutations_applied b
          ON b.client_id = a.client_id
         AND b.seq < a.seq
         AND b.deleted_at IS NULL
       WHERE EXISTS (
         SELECT 1 FROM sync_engine_observability_events eb
          WHERE eb.mutation_id = b.mutation_id
            AND eb.user_id = ec.user_id)
    )
    SELECT a.id, a.mutation_id, a.created_at,
      COALESCE(ec.logged, 0) AS logged,
      CASE
        WHEN a.status = ${'applied'} THEN COALESCE(ec.persisted_count, 0)
        WHEN a.status = ${'rejected'} THEN COALESCE(ec.rejected_count, 0)
        ELSE 0
      END AS matching,
      pr.previous_at
      FROM settled a
      LEFT JOIN event_counts ec ON ec.mutation_id = a.mutation_id
      LEFT JOIN prior_receipts pr ON pr.settled_id = a.id AND pr.rn = 1
     ORDER BY a.created_at, a.id
  `;
}

export async function reconcileMutationReceipts(
  db: Pick<SqlClient, 'query' | 'run'>,
  deps: {
    readonly now: () => number;
    readonly report: (verdict: ReceiptVerdict) => void;
    readonly limit?: number;
  }
): Promise<readonly ReceiptVerdict[]> {
  const nowMs = deps.now();
  const settledMs = nowMs - RECEIPT_SETTLE_MS;
  const after = (await readMark(db)) ?? {
    at: new Date(settledMs - RECEIPT_FIRST_LOOKBACK_MS).toISOString(),
    id: '',
  };
  const rows = await db.query(
    settledReceipts({
      after,
      settledAt: new Date(settledMs).toISOString(),
      limit: deps.limit ?? RECEIPT_CHECK_LIMIT,
    })
  );
  const last = rows.at(-1);
  if (last === undefined) return [];
  const nowIso = new Date(nowMs).toISOString();
  const throughAt = new Date(last.created_at).toISOString();
  await db.run(sql`
    INSERT INTO sync_engine_receipt_checks (
      id, checked_through_at, checked_through_id, created_at, updated_at, deleted_at
    ) VALUES (${MARK_ID}, ${throughAt}, ${last.id}, ${nowIso}, ${nowIso}, ${null})
    ON CONFLICT (id) DO UPDATE
       SET checked_through_at = excluded.checked_through_at,
           checked_through_id = excluded.checked_through_id,
           updated_at = excluded.updated_at
  `);
  const verdicts = rows.map((row) => ({
    mutationId: row.mutation_id,
    problems: receiptProblems(row),
  }));
  for (const verdict of verdicts) deps.report(verdict);
  return verdicts;
}
