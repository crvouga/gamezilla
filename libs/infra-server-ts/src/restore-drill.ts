/**
 * The restore drill's verdict (`scripts/restore-drill.ts`): does a copy
 * restored from production's newest backup hold what production held when
 * that backup started? Pure: the script reads both databases and hands the
 * snapshots here.
 *
 * Production keeps changing after the backup, so the copy is never compared
 * with production as it is now. Each rule below holds for any honest copy,
 * whatever happened after the backup, because of two invariants of this
 * codebase:
 *
 *   - Schema changes are expand-only (`@libs/runtime#migrate`): production
 *     never drops a table, so every table the copy has, production has too.
 *   - Domain rows are soft-delete only (`NO_HARD_DELETE`): production never
 *     loses a row, so it holds at least as many rows as the copy in every
 *     domain table.
 *
 * Complete table loss shows up as a core table the copy lacks, or
 * one that is empty although production held rows created before the backup
 * started. Partial loss and changed contents can still pass these counts.
 */

/**
 * Domain tables that hold what people keep: their accounts, their profiles,
 * spaces, puzzle catalog, saved progress and deletion journals. Every one is soft-delete
 * only and carries the managed `created_at`.
 */
export const CORE_TABLES: readonly string[] = [
  'auth_users',
  'profile',
  'spaces',
  'chess_puzzles',
  'puzzle_content_attempts',
  'puzzle_content_positions',
  'puzzle_content_completions',
  'profile_deletion_receipts',
  'profile_account_privacy',
];

/** One core table's rows in one database. */
export type TableRows = {
  /** Every row, tombstones included. */
  readonly total: number;
  /** Rows whose `created_at` is before the backup started. */
  readonly createdBefore: number;
};

/** What the drill reads from one database. */
export type DatabaseSnapshot = {
  /** Base tables in the app's schema. */
  readonly tables: readonly string[];
  /** Rows of each core table the database has. */
  readonly rows: Readonly<Record<string, TableRows>>;
};

/** Structural failures; an empty result is not proof of exact contents. */
export function restoreProblems(input: {
  readonly production: DatabaseSnapshot;
  readonly restored: DatabaseSnapshot;
  readonly coreTables?: readonly string[];
}): readonly string[] {
  const { production, restored } = input;
  const core = input.coreTables ?? CORE_TABLES;
  if (restored.tables.length === 0) return ['the copy holds no tables'];
  const live = new Set(production.tables);
  const copied = new Set(restored.tables);
  const problems: string[] = [];
  for (const table of [...copied].sort()) {
    if (!live.has(table))
      problems.push(
        `the copy has table ${table}, which production does not: it is not a copy of this database`
      );
  }
  for (const table of core) {
    if (!copied.has(table)) {
      problems.push(`the copy lacks table ${table}`);
      continue;
    }
    problems.push(
      ...rowProblems(table, production.rows[table], restored.rows[table])
    );
  }
  return problems;
}

function rowProblems(
  table: string,
  live: TableRows | undefined,
  copy: TableRows | undefined
): readonly string[] {
  if (live === undefined) return [`production's ${table} was not read`];
  if (copy === undefined) return [`the copy's ${table} was not read`];
  const problems: string[] = [];
  if (live.createdBefore > 0 && copy.total === 0)
    problems.push(
      `the copy's ${table} is empty, but production held ${String(live.createdBefore)} rows created before the backup started`
    );
  if (copy.total > live.total)
    problems.push(
      `the copy's ${table} has ${String(copy.total)} rows, more than production's ${String(live.total)}: production never removes a row, so this is not its copy`
    );
  return problems;
}
