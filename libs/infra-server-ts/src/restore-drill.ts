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

export type TableRows = {
  readonly total: number;
  readonly createdBefore: number;
};

export type DatabaseSnapshot = {
  readonly tables: readonly string[];
  readonly rows: Readonly<Record<string, TableRows>>;
};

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
