import { expect, test } from 'bun:test';
import { fingerprintSql } from '@pkgs/db-indexes-root-shared-ts/fingerprint';
import { planIndexes } from '@pkgs/db-indexes-root-shared-ts/plan';
import { orderColumnExtendsIndex } from '@pkgs/db-indexes-root-shared-ts/schema-coverage';
import type {
  AccessPath,
  IndexInfo,
  WorkloadManifest,
} from '@pkgs/db-indexes-root-shared-ts/types';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { fixedClock, RecordingPort } from './recording-port';

const TABLES = ['notes', 'spaces'] as const;
const COLUMNS = ['id', 'a', 'b', 'c', 'd'] as const;
const PREDICATES = [null, 'deleted_at IS NULL'] as const;
const PLAN_CONFIG = {
  minTableRows: 0,
  requireEvalImprovement: false,
  maxIndexesPerTable: 16,
};

type Shape = {
  readonly table: string;
  readonly columns: readonly string[];
  readonly predicate: string | null;
};

const columnList = (max: number) =>
  fc.uniqueArray(fc.constantFrom(...COLUMNS), { maxLength: max });

const accessPath: fc.Arbitrary<AccessPath> = fc.record({
  table: fc.constantFrom(...TABLES),
  equality: columnList(3),
  range: columnList(1),
  orderBy: columnList(1),
  selectList: columnList(2),
  partialPredicate: fc.constantFrom(...PREDICATES),
});

const declaredIndex: fc.Arbitrary<IndexInfo> = fc
  .record({
    table: fc.constantFrom(...TABLES),
    columns: columnList(3).filter((columns) => columns.length > 0),
    predicate: fc.constantFrom(...PREDICATES),
  })
  .map((ix) => ({
    ...ix,
    name: `ix_${ix.table}_${ix.columns.join('_')}_${ix.predicate === null ? 'all' : 'live'}`,
    include: [],
    isUnique: false,
    isPrimary: false,
    isValid: true,
    isOwned: false,
  }));

function primaryKeys(): IndexInfo[] {
  return TABLES.map((table) => ({
    name: `${table}_pkey`,
    table,
    columns: ['id'],
    include: [],
    predicate: null,
    isUnique: true,
    isPrimary: true,
    isValid: true,
    isOwned: false,
  }));
}

function lookupKey(path: AccessPath): {
  readonly equality: readonly string[];
  readonly rest: readonly string[];
} {
  const equality = [...new Set(path.equality)];
  const rest: string[] = [];
  for (const column of path.range) {
    if (!equality.includes(column) && !rest.includes(column)) {
      rest.push(column);
    }
  }
  for (const column of path.orderBy) {
    if (!orderColumnExtendsIndex(column)) continue;
    if (!equality.includes(column) && !rest.includes(column)) {
      rest.push(column);
    }
  }
  return { equality, rest };
}

const MAX_PERMUTATIONS = 720;

function permutations(items: readonly string[]): string[][] {
  let partial: string[][] = [[]];
  for (let depth = 0; depth < items.length; depth++) {
    partial = partial.flatMap((prefix) =>
      items
        .filter((item) => !prefix.includes(item))
        .map((item) => [...prefix, item])
    );
    if (partial.length > MAX_PERMUTATIONS) {
      throw new Error(`more than ${String(MAX_PERMUTATIONS)} permutations`);
    }
  }
  return partial;
}

function isPrefix(prefix: readonly string[], of: readonly string[]): boolean {
  return (
    prefix.length <= of.length && prefix.every((column, i) => column === of[i])
  );
}

function serves(index: Shape, path: AccessPath): boolean {
  if (index.table !== path.table) return false;
  if (index.predicate !== null && index.predicate !== path.partialPredicate) {
    return false;
  }
  const { equality, rest } = lookupKey(path);
  if (equality.length + rest.length === 0) return false;
  return permutations(equality).some((order) =>
    isPrefix([...order, ...rest], index.columns)
  );
}

function onlyServedBy(
  index: Shape,
  others: readonly Shape[],
  path: AccessPath
): boolean {
  return serves(index, path) && !others.some((other) => serves(other, path));
}

function needsIndex(path: AccessPath, declared: readonly Shape[]): boolean {
  const { equality, rest } = lookupKey(path);
  if (equality.length + rest.length === 0) return false;
  if (equality.includes('id')) return false;
  if (equality.length === 0 && rest[0] === 'id') return false;
  return !declared.some((index) => serves(index, path));
}

function manifestFor(paths: readonly AccessPath[]): WorkloadManifest {
  return {
    version: 1,
    queries: paths.map((_, i) => {
      const sql = `SELECT ${String(i)}`;
      return {
        name: `q${String(i)}`,
        hydrates: [],
        statements: [
          { index: 0, sql, fingerprint: fingerprintSql(sql), weight: 1 },
        ],
      };
    }),
  };
}

class PathPort extends RecordingPort {
  constructor(
    private readonly paths: readonly AccessPath[],
    indexes: readonly IndexInfo[]
  ) {
    super({
      indexes,
      tables: TABLES.map((name) => ({ name, estimatedRows: 1_000_000 })),
      usage: [],
      metas: [],
    });
  }

  override parseStatement(sql: string) {
    const path = this.paths[Number(sql.slice('SELECT '.length))];
    if (path === undefined) throw new Error(`unknown statement ${sql}`);
    return { ok: true, tables: [path.table], paths: [path] };
  }
}

async function planShapes(
  paths: readonly AccessPath[],
  declared: readonly IndexInfo[]
): Promise<Shape[]> {
  const plan = await planIndexes({
    manifest: manifestFor(paths),
    db: new PathPort(paths, [...primaryKeys(), ...declared]),
    clock: fixedClock(0),
    config: PLAN_CONFIG,
  });
  return plan.desired.map((c) => ({
    table: c.definition.table,
    columns: c.definition.columns.map((column) => column.name),
    predicate: c.definition.predicate,
  }));
}

const workload = fc.record({
  paths: fc.array(accessPath, { minLength: 1, maxLength: 12 }),
  declared: fc.array(declaredIndex, { maxLength: 4 }),
});

test('planned indexes serve every access path that needs one', async () => {
  await assertProperty(
    'autoidx soundness',
    fc.asyncProperty(workload, async ({ paths, declared }) => {
      const desired = await planShapes(paths, declared);
      for (const path of paths) {
        if (!needsIndex(path, declared)) continue;
        expect(desired.some((index) => serves(index, path))).toBe(true);
      }
    })
  );
});

test('every planned index is necessary: dropping it leaves an access path unserved', async () => {
  await assertProperty(
    'autoidx minimality',
    fc.asyncProperty(workload, async ({ paths, declared }) => {
      const desired = await planShapes(paths, declared);
      const needy = paths.filter((path) => needsIndex(path, declared));
      for (const index of desired) {
        const others = desired.filter((other) => other !== index);
        expect(needy.some((path) => onlyServedBy(index, others, path))).toBe(
          true
        );
      }
    })
  );
});

test('no planned index is a key prefix of another index or led by the primary key', async () => {
  await assertProperty(
    'autoidx non-redundancy',
    fc.asyncProperty(workload, async ({ paths, declared }) => {
      const desired = await planShapes(paths, declared);
      const all: Shape[] = [...declared, ...primaryKeys(), ...desired];
      for (const index of desired) {
        expect(index.columns[0]).not.toBe('id');
        const covering = all.filter(
          (other) =>
            other !== index &&
            other.table === index.table &&
            (other.predicate === null || other.predicate === index.predicate) &&
            isPrefix(index.columns, other.columns)
        );
        expect(covering).toEqual([]);
      }
    })
  );
});
