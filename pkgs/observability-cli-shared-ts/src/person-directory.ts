import type {
  IdentityLookup,
  NameLookup,
} from '@pkgs/observability-root-shared-ts/identity-resolver';
import { normalizePersonName } from '@pkgs/observability-root-shared-ts/person-name';
import sql, { ident, join, type Sql } from '@pkgs/sql-root-shared-ts/sql';

type IdRow = { readonly id: string };

/** The read-only query port the directory needs: rows are always `{ id }`. */
export type DirectoryDb = {
  query(statement: Sql<IdRow>): Promise<IdRow[]>;
};

export function peopleByName(db: DirectoryDb): NameLookup {
  return async (value) => {
    const name = normalizePersonName(value);
    const users = await namedIds(db, 'idp_users', 'id', name);
    const accounts = await namedIds(db, 'idp_accounts', 'user_id', name);
    return accountsOfIdentities(db, [...new Set([...users, ...accounts])]);
  };
}

export function peopleByEmail(db: DirectoryDb): IdentityLookup {
  return async (email) => {
    const rows = await db.query(sql<IdRow>`
      SELECT id
      FROM idp_users
      WHERE lower(email) = ${email}
        AND deleted_at IS NULL
      LIMIT 1
    `);
    const identity = rows[0]?.id;
    if (identity === undefined) return null;
    return (await accountsOfIdentities(db, [identity]))[0] ?? null;
  };
}

export async function accountsOfIdentities(
  db: DirectoryDb,
  identities: readonly string[]
): Promise<readonly string[]> {
  if (identities.length === 0) return [];
  const rows = await db.query(sql<IdRow>`
    SELECT DISTINCT user_id AS id
    FROM auth_external_accounts
    WHERE provider = 'idp'
      AND external_id IN (${join(identities)})
      AND deleted_at IS NULL
    LIMIT 20
  `);
  return rows.map((row) => row.id);
}

async function namedIds(
  db: DirectoryDb,
  table: 'idp_users' | 'idp_accounts',
  column: 'id' | 'user_id',
  name: string
): Promise<readonly string[]> {
  const rows = await db.query(sql<IdRow>`
    SELECT ${ident(column)} AS id
    FROM ${ident(table)}
    WHERE lower(regexp_replace(btrim(name), ${'\\s+'}, ' ', 'g')) = ${name}
      AND deleted_at IS NULL
    LIMIT 20
  `);
  return rows.map((row) => row.id);
}
