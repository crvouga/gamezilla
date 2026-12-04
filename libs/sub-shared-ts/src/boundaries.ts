import { extractQueryTables } from '@pkgs/sync-engine-shared-ts/extract-workload';
import { queryRegistry } from '@pkgs/sync-engine-shared-ts/queries-registry';

import { flattenSubs } from './flatten';
import type { SubManifest } from './manifest';

export type TableBoundaryViolation = {
  readonly sub: string;
  readonly kind: 'undeclared-read' | 'unknown-foreign' | 'unused-foreign';
  readonly table: string;
  readonly query?: string;
};

function describe(violation: TableBoundaryViolation): string {
  const where =
    violation.query === undefined ? '' : ` (query '${violation.query}')`;
  switch (violation.kind) {
    case 'undeclared-read':
      return `${violation.sub}: reads '${violation.table}'${where}, which it neither owns nor declares in readsForeign`;
    case 'unknown-foreign':
      return `${violation.sub}: declares readsForeign '${violation.table}', which no sub in this composition owns`;
    case 'unused-foreign':
      return `${violation.sub}: declares readsForeign '${violation.table}' but no query reads it — drop it`;
  }
}

function ownersOf(subs: readonly SubManifest[]): ReadonlyMap<string, string> {
  const owners = new Map<string, string>();
  for (const sub of subs) {
    for (const table of sub.tables) owners.set(table.name, sub.name);
  }
  return owners;
}

type ForeignRead = { readonly query: string; readonly table: string };

function unknownForeignViolations(
  sub: SubManifest,
  owners: ReadonlyMap<string, string>,
  declared: ReadonlySet<string>
): TableBoundaryViolation[] {
  return [...declared]
    .filter((table) => !owners.has(table))
    .map(
      (table): TableBoundaryViolation => ({
        sub: sub.name,
        kind: 'unknown-foreign',
        table,
      })
    );
}

function foreignReads(
  sub: SubManifest,
  owners: ReadonlyMap<string, string>,
  byQuery: ReadonlyMap<string, Iterable<string>>
): ForeignRead[] {
  const own = new Set(sub.tables.map((t) => t.name));
  const reads: ForeignRead[] = [];
  for (const [query, tables] of byQuery) {
    for (const table of tables) {
      if (!own.has(table) && owners.has(table)) reads.push({ query, table });
    }
  }
  return reads;
}

function undeclaredReadViolations(
  sub: SubManifest,
  declared: ReadonlySet<string>,
  reads: readonly ForeignRead[]
): TableBoundaryViolation[] {
  return reads
    .filter((read) => !declared.has(read.table))
    .map(
      (read): TableBoundaryViolation => ({
        sub: sub.name,
        kind: 'undeclared-read',
        table: read.table,
        query: read.query,
      })
    );
}

function unusedForeignViolations(
  sub: SubManifest,
  owners: ReadonlyMap<string, string>,
  declared: ReadonlySet<string>,
  reads: readonly ForeignRead[]
): TableBoundaryViolation[] {
  const touched = new Set(reads.map((read) => read.table));
  return [...declared]
    .filter((table) => owners.has(table) && !touched.has(table))
    .map(
      (table): TableBoundaryViolation => ({
        sub: sub.name,
        kind: 'unused-foreign',
        table,
      })
    );
}

async function violationsForSub(args: {
  readonly sub: SubManifest;
  readonly owners: ReadonlyMap<string, string>;
}): Promise<TableBoundaryViolation[]> {
  const { sub, owners } = args;
  const declared = new Set(sub.readsForeign ?? []);
  const unknown = unknownForeignViolations(sub, owners, declared);
  if (sub.queries.length === 0) return unknown;
  const byQuery = await extractQueryTables(queryRegistry([...sub.queries]));
  const reads = foreignReads(sub, owners, byQuery);
  return [
    ...unknown,
    ...undeclaredReadViolations(sub, declared, reads),
    ...unusedForeignViolations(sub, owners, declared, reads),
  ];
}

export async function findTableBoundaryViolations(
  roots: readonly SubManifest[]
): Promise<readonly TableBoundaryViolation[]> {
  const subs = flattenSubs(roots, 'findTableBoundaryViolations');
  const owners = ownersOf(subs);
  const found = await Promise.all(
    subs.map((sub) => violationsForSub({ sub, owners }))
  );
  return found.flat();
}

export async function assertTableBoundaries(
  roots: readonly SubManifest[]
): Promise<void> {
  const violations = await findTableBoundaryViolations(roots);
  if (violations.length === 0) return;
  throw new Error(
    [
      'sub table boundaries violated:',
      ...violations.map((v) => `  ${describe(v)}`),
    ].join('\n')
  );
}
