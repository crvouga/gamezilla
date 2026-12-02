import fc from 'fast-check';

export type GenTable = {
  readonly name: string;
  readonly columns: readonly string[];
  readonly estimatedRows: number;
};

export type GenSchema = {
  readonly tables: readonly GenTable[];
};

const ROW_BUCKETS = [0, 9_999, 10_000, 10_001, 1_000_000] as const;

const arbIdent = fc
  .stringMatching(/^[a-z][a-z0-9_]{0,11}$/)
  .filter((s) => s !== 'id' && s.length > 0);

// At most 12 tables are generated, so 64 suffixes always find a free name.
const MAX_NAME_SUFFIX = 64;

function uniqueTableName(base: string, seen: ReadonlySet<string>): string {
  if (!seen.has(base)) return base;
  for (let n = 0; n < MAX_NAME_SUFFIX; n++) {
    const candidate = `${base}_${String(n)}`;
    if (!seen.has(candidate)) return candidate;
  }
  throw new Error(`no free table name for ${base}`);
}

type RawTable = {
  readonly name: string;
  readonly colCount: number;
  readonly estimatedRows: number;
};

function genTable(raw: RawTable, name: string): GenTable {
  const cols = new Set<string>(['id']);
  const extra = Math.min(raw.colCount, 23);
  for (let c = 0; c < extra; c++) {
    cols.add(`c${String(c)}`);
  }
  return {
    name,
    columns: [...cols],
    estimatedRows: raw.estimatedRows,
  };
}

function buildTables(raw: readonly RawTable[]): GenSchema {
  const seen = new Set<string>();
  const tables: GenTable[] = [];
  for (const entry of raw) {
    const name = uniqueTableName(entry.name, seen);
    seen.add(name);
    tables.push(genTable(entry, name));
  }
  return { tables };
}

export const genSchema: fc.Arbitrary<GenSchema> = fc
  .integer({ min: 1, max: 12 })
  .chain((tableCount) =>
    fc.array(
      fc.record({
        name: arbIdent,
        colCount: fc.integer({ min: 1, max: 23 }),
        estimatedRows: fc.constantFrom(...ROW_BUCKETS),
      }),
      { minLength: tableCount, maxLength: tableCount }
    )
  )
  .map(buildTables);
