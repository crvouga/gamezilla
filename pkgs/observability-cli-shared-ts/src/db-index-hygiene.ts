import type { DbHygieneFinding } from './db-hygiene';

type IndexKey = {
  readonly column: string;
  readonly options: number;
  readonly opclass: string;
  readonly collation: string;
};

export type IndexHygieneRow = {
  readonly table_name: string;
  readonly index_name: string;
  readonly is_primary: boolean | string;
  readonly is_unique: boolean | string;
  readonly is_valid: boolean | string;
  readonly predicate: string | null;
  readonly access_method: string;
  readonly keys: readonly IndexKey[];
  readonly included_columns: readonly string[];
  readonly index_comment?: string | null;
};

function bool(value: boolean | string): boolean {
  return value === true || value === 't' || value === 'true';
}

type ParsedIndex = {
  readonly table: string;
  readonly name: string;
  readonly isPrimary: boolean;
  readonly isUnique: boolean;
  readonly isValid: boolean;
  readonly predicate: string;
  readonly accessMethod: string;
  readonly keys: readonly IndexKey[];
  readonly includedColumns: readonly string[];
  readonly retiring: boolean;
};

function isRetiringIndex(row: IndexHygieneRow): boolean {
  if (!/^autoidx_[a-z][a-z0-9_]{0,39}_[0-9a-f]{8}$/.test(row.index_name)) {
    return false;
  }
  if (!row.index_comment) return false;
  try {
    const metadata: unknown = JSON.parse(row.index_comment);
    return (
      typeof metadata === 'object' &&
      metadata !== null &&
      'name' in metadata &&
      metadata.name === row.index_name &&
      'deprecatedAt' in metadata &&
      typeof metadata.deprecatedAt === 'number' &&
      Number.isFinite(metadata.deprecatedAt)
    );
  } catch {
    return false;
  }
}

function parseIndexRow(row: IndexHygieneRow): ParsedIndex {
  return {
    table: row.table_name,
    name: row.index_name,
    isPrimary: bool(row.is_primary),
    isUnique: bool(row.is_unique),
    isValid: bool(row.is_valid),
    predicate: row.predicate ?? '',
    accessMethod: row.access_method,
    keys: row.keys,
    includedColumns: row.included_columns,
    retiring: isRetiringIndex(row),
  };
}

function coversIndex(covering: ParsedIndex, index: ParsedIndex): boolean {
  return (
    covering.accessMethod === 'btree' &&
    index.accessMethod === 'btree' &&
    covering.predicate === index.predicate &&
    index.keys.length > 0 &&
    index.keys.every((key, position) => {
      const other = covering.keys[position];
      return (
        other !== undefined &&
        key.column === other.column &&
        key.options === other.options &&
        key.opclass === other.opclass &&
        key.collation === other.collation
      );
    }) &&
    index.includedColumns.every(
      (column) =>
        covering.includedColumns.includes(column) ||
        covering.keys.some((key) => key.column === column)
    )
  );
}

function describeIndexColumns(index: ParsedIndex): string {
  return [
    ...index.keys.map((key) => key.column),
    ...index.includedColumns,
  ].join(', ');
}

function redundantIndexRemediation(name: string): string {
  if (name.startsWith('autoidx_')) {
    return `Review the workload index plan for ${name} and let index reconciliation retire it after the plan no longer requires it.`;
  }
  if (name.startsWith('ix_')) {
    return `Remove ${name} from table definitions and add it to RETIRED_DECLARED_INDEX_NAMES.`;
  }
  return `Confirm that ${name} is unnecessary and retire it through the schema that manages it.`;
}

function isRedundancyReplacement(
  other: ParsedIndex,
  index: ParsedIndex
): boolean {
  return (
    other.name !== index.name &&
    !other.retiring &&
    coversIndex(other, index) &&
    (!coversIndex(index, other) ||
      index.retiring ||
      other.isUnique ||
      other.isPrimary ||
      other.name < index.name)
  );
}

export function evaluateIndexHygiene(
  rows: readonly IndexHygieneRow[],
  findings: DbHygieneFinding[]
): void {
  const parsed = rows.map(parseIndexRow);
  const byTable = new Map<string, ParsedIndex[]>();
  for (const ix of parsed) {
    if (!ix.isValid) {
      findings.push({
        kind: 'invalid_index',
        summary: `Invalid index ${ix.name} on ${ix.table} (${describeIndexColumns(ix)})`,
        remediation: `Remove invalid index ${ix.name} concurrently and let schema reconciliation rebuild it.`,
      });
      continue;
    }
    const list = byTable.get(ix.table) ?? [];
    list.push(ix);
    byTable.set(ix.table, list);
  }
  for (const [table, indexes] of byTable) {
    for (const ix of indexes) {
      if (ix.isPrimary || ix.isUnique) continue;
      const covering = indexes.find((other) =>
        isRedundancyReplacement(other, ix)
      );
      if (covering !== undefined) {
        findings.push({
          kind: 'redundant_index',
          summary: `Redundant index ${ix.name} on ${table} (${describeIndexColumns(ix)}) is prefix-covered by ${covering.name} (${describeIndexColumns(covering)})`,
          remediation: redundantIndexRemediation(ix.name),
        });
      }
    }
  }
}
