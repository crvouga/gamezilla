import { expect, test } from 'bun:test';
import { extractAppWorkload } from '@libs/runtime-server-ts/app-workload';
import { APP_QUERIES } from '@libs/runtime-shared-ts/app-queries';
import { appSchema } from '@libs/runtime-shared-ts/app-schema';
import { analyzeIndexability } from '@pkgs/db-indexes-root-shared-ts/indexability';
import { parseWithNodeSqlParser } from '@pkgs/db-indexes-root-shared-ts/parse-node-sql';
import { pkSchemaIndexes } from '@pkgs/db-indexes-root-shared-ts/schema-coverage';
import { extractWorkload } from '@pkgs/sync-engine-shared-ts/extract-workload';
import { isResultQuery } from '@pkgs/sync-engine-shared-ts/queries-types';

test('app workload captures every registered query and identifies the object-store-only result', async () => {
  const manifest = await extractAppWorkload();
  expect(manifest.queries.map(({ name }) => name)).toEqual(
    Object.keys(APP_QUERIES).sort()
  );
  expect(
    manifest.queries
      .filter(({ statements }) => statements.length === 0)
      .map(({ name }) => name)
  ).toEqual(['puzzleCatalogueSource']);
});

test('workload extraction rejects an incomplete result runner registry', async () => {
  await expect(extractWorkload(APP_QUERIES, undefined, {})).rejects.toThrow(
    'workload runner for'
  );
});

test('every result query statement is classified by the PostgreSQL index analyzer', async () => {
  const manifest = await extractAppWorkload();
  const queries = manifest.queries.filter(({ name }) => {
    const contract = APP_QUERIES[name];
    return contract !== undefined && isResultQuery(contract);
  });
  const snapshot = appSchema.snapshot();
  const schemaIndexes = [
    ...pkSchemaIndexes(Object.keys(snapshot.tables)),
    ...[...snapshot.indexes, ...snapshot.uniqueIndexes].map(
      ([table, ...columns]) => ({ table, columns })
    ),
    ...(snapshot.partialIndexes ?? []).map((ix) => ({
      table: ix.table,
      columns: ix.columns,
      predicate: ix.whereNull.map((c) => `${c} IS NULL`).join(' AND '),
    })),
  ];
  const report = analyzeIndexability({
    manifest: { ...manifest, queries },
    schemaIndexes,
    catalogTables: new Set(),
    parseStatement: (sql) => parseWithNodeSqlParser(sql, 'PostgreSQL'),
  });
  expect(report.classified).toBe(
    queries.reduce((count, query) => count + query.statements.length, 0)
  );
  expect(report.gaps).toEqual([]);
});
