import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { REPLAY_LOG_EVENTS } from './replay-mutation';

/**
 * Receipts younger than this are left for a later pass: a replay transaction
 * that began earlier may still commit a receipt created before them, and the
 * pass reads each receipt once, in creation order.
 */
export const RECEIPT_SETTLE_MS = 5 * 60_000;

/** The most receipts one pass checks; the rest wait for the next pass. */
export const RECEIPT_CHECK_LIMIT = 1_000;

/** Where the first pass starts, with no earlier pass to continue from. */
export const RECEIPT_FIRST_LOOKBACK_MS = 60 * 60_000;

const MARK_ID = 'mutation-receipts';

/**
 * What a confirmed change's receipt says about how it was kept:
 * - `lost`: no record of the outcome its receipt confirms (or another one);
 * - `duplicated`: its outcome was recorded more than once;
 * - `out_of_order`: the same person's device made the change before it
 *   (lower client sequence) yet it was stored after this one.
 */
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

/**
 * Settled receipts after the mark, oldest first, each with what the replay
 * log and the same person's earlier change say about it. One statement:
 * every lookup is by an indexed mutation id or (client, sequence).
 */
function settledReceipts(args: {
  readonly after: { readonly at: string; readonly id: string };
  readonly settledAt: string;
  readonly limit: number;
}) {
  const { persisted, rejected } = REPLAY_LOG_EVENTS;
  return sql<ReceiptRow>`
    SELECT a.id, a.mutation_id, a.created_at,
      (SELECT COUNT(*) FROM sync_engine_observability_events e
        WHERE e.mutation_id = a.mutation_id
          AND e.event_name IN (${persisted}, ${rejected})) AS logged,
      (SELECT COUNT(*) FROM sync_engine_observability_events e
        WHERE e.mutation_id = a.mutation_id
          AND ((a.status = ${'applied'} AND e.event_name = ${persisted})
            OR (a.status = ${'rejected'} AND e.event_name = ${rejected}))) AS matching,
      (SELECT b.created_at FROM sync_engine_mutations_applied b
        WHERE b.client_id = a.client_id AND b.seq < a.seq
          AND b.deleted_at IS NULL
          AND EXISTS (
            SELECT 1 FROM sync_engine_observability_events eb
              JOIN sync_engine_observability_events ea
                ON ea.user_id = eb.user_id
             WHERE eb.mutation_id = b.mutation_id
               AND ea.mutation_id = a.mutation_id)
        ORDER BY b.seq DESC
        LIMIT 1) AS previous_at
      FROM sync_engine_mutations_applied a
     WHERE a.deleted_at IS NULL
       AND a.created_at <= ${args.settledAt}
       AND (a.created_at > ${args.after.at}
         OR (a.created_at = ${args.after.at} AND a.id > ${args.after.id}))
     ORDER BY a.created_at, a.id
     LIMIT ${args.limit}
  `;
}

/**
 * Checks each confirmed change once, a bounded batch per pass: every receipt
 * of a replayed client write must have exactly one matching record of its
 * outcome in the replay log, and the same person's device must have had its
 * changes stored in the order it made them. The mark moves past the batch
 * before any verdict is reported, so a failed pass reports nothing twice.
 */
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
