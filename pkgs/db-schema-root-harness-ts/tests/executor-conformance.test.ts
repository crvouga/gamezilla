import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createMockingbirdPostgresTestClient } from '@pkgs/db-schema-postgres-server-ts/mockingbird-postgres-test-client';
import { readPostgresCatalog } from '@pkgs/db-schema-postgres-shared-ts/catalog';
import { postgres } from '@pkgs/db-schema-postgres-shared-ts/driver';
import {
  type ColJson,
  declaredFromInput,
  nameOf,
  postColumns,
  TABLE,
  type VectorFile,
} from '@pkgs/db-schema-root-harness-ts/conformance';
import { FORMAL_ROOT } from '@pkgs/db-schema-root-harness-ts/toolchain';
import { parseVectorFile } from '@pkgs/db-schema-root-harness-ts/vector-file-parse';
import { fingerprintForIndexDef } from '@pkgs/db-schema-root-shared-ts/index-fingerprint';
import type {
  PostgresSqlClient,
  SqlClient,
} from '@pkgs/sql-client-root-shared-ts/interface';
import { raw } from '@pkgs/sql-root-shared-ts/sql';

const file = parseVectorFile(
  readFileSync(join(FORMAL_ROOT, 'vectors', 'server-plan.json'), 'utf8')
);

const PG_TYPE: Readonly<Record<string, string>> = {
  text: 'text',
  integer: 'bigint',
  json: 'jsonb',
  timestamp: 'timestamptz',
};

function columnSql(col: ColJson): string {
  const type =
    col.ty === 'integer' && col.narrow ? 'integer' : (PG_TYPE[col.ty] ?? '');
  const parts = [`"${nameOf(col.name)}"`, type];
  if (col.name === 0) parts.push('PRIMARY KEY');
  else if (!col.nullable) parts.push('NOT NULL');
  if (col.hasDefault) parts.push('DEFAULT now()');
  return parts.join(' ');
}

type Vector = VectorFile['vectors'][number];

function materializable(vector: Vector): boolean {
  const table = vector.input.table;
  if (vector.input.dbIndexes.some((ix) => !ix.valid)) return false;
  if (table === null) return true;
  const present = new Set(table.cols.map((c) => c.name));
  const referenced = [
    ...vector.input.dbIndexes.map((ix) => ix.cols),
    ...table.uniques,
  ];
  return referenced.every((cols) => cols.every((c) => present.has(c)));
}

async function materialize(client: SqlClient, vector: Vector): Promise<void> {
  const table = vector.input.table;
  if (table === null) return;
  await client.run(
    raw(`CREATE TABLE "${TABLE}" (${table.cols.map(columnSql).join(', ')})`)
  );
  const columns = (cols: readonly number[]) =>
    cols.map((c) => `"${nameOf(c)}"`).join(', ');
  for (const unique of table.uniques) {
    const name = fingerprintForIndexDef([TABLE, ...unique.map(nameOf)], true);
    await client.run(
      raw(`CREATE UNIQUE INDEX "${name}" ON "${TABLE}" (${columns(unique)})`)
    );
  }
  for (const ix of vector.input.dbIndexes) {
    const name = fingerprintForIndexDef([TABLE, ...ix.cols.map(nameOf)], false);
    await client.run(
      raw(`CREATE INDEX "${name}" ON "${TABLE}" (${columns(ix.cols)})`)
    );
  }
}

async function executeAndRead(
  harness: { readonly sqlClient: PostgresSqlClient },
  vector: Vector
): Promise<readonly string[]> {
  const client = harness.sqlClient;
  await materialize(client, vector);
  const declared = declaredFromInput(vector.input);
  const schema = {
    _declared: declared,
    snapshot: () => {
      throw new Error('unused');
    },
  };
  await postgres(schema, client, { indexPhase: 'inline' }).reconcile();
  return postColumns(await readPostgresCatalog(client, declared));
}

describe('the production executor against the Lean reference, on a Postgres engine', () => {
  test('every plan Lean accepts reaches the Lean catalog when executed', async () => {
    let executed = 0;
    for (const [at, vector] of file.vectors.entries()) {
      const expected = vector.all;
      if ('drift' in expected || !materializable(vector)) continue;
      const harness = await createMockingbirdPostgresTestClient('executor');
      try {
        expect({ at, post: await executeAndRead(harness, vector) }).toEqual({
          at,
          post: expected.post ?? [],
        });
        executed += 1;
      } finally {
        await harness.close();
      }
    }
    expect(executed).toBeGreaterThan(40);
  }, 120_000);
});
