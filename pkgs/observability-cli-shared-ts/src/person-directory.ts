import type {
  IdentityLookup,
  NameLookup,
} from '@pkgs/observability-root-shared-ts/identity-resolver';
import { normalizePersonName } from '@pkgs/observability-root-shared-ts/person-name';
import sql, { join, type Sql } from '@pkgs/sql-root-shared-ts/sql';

type DirectoryRow = {
  readonly id: string;
  readonly name?: string | null;
};

const NAME_SCAN_LIMIT = 2_000;
const NAME_RESULT_LIMIT = 20;

export type DirectoryDb = {
  query(statement: Sql<DirectoryRow>): Promise<DirectoryRow[]>;
};

export function peopleByName(db: DirectoryDb): NameLookup {
  return async (value) => {
    const name = normalizePersonName(value);
    const users = await userIdsByName(db, name);
    const accounts = await accountUserIdsByName(db, name);
    return accountsOfIdentities(db, [...new Set([...users, ...accounts])]);
  };
}

export function peopleByEmail(db: DirectoryDb): IdentityLookup {
  return async (email) => {
    const normalized = email.trim().toLowerCase();
    const rows = await db.query(sql<DirectoryRow>`
      SELECT id
      FROM idp_users
      WHERE email = ${normalized}
        AND deleted_at IS NULL
      ORDER BY id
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
  const rows = await db.query(sql<DirectoryRow>`
    SELECT DISTINCT user_id AS id
    FROM auth_external_accounts
    WHERE provider = 'idp'
      AND external_id IN (${join(identities)})
      AND deleted_at IS NULL
    ORDER BY user_id
    LIMIT 20
  `);
  return rows.map((row) => row.id);
}

function matchedIds(rows: readonly DirectoryRow[], name: string): readonly string[] {
  const matched: string[] = [];
  for (const row of rows) {
    if (typeof row.name !== 'string') continue;
    if (normalizePersonName(row.name) !== name) continue;
    matched.push(row.id);
    if (matched.length >= NAME_RESULT_LIMIT) break;
  }
  return matched;
}

async function userIdsByName(db: DirectoryDb, name: string): Promise<readonly string[]> {
  const rows = await db.query(sql<DirectoryRow>`
    SELECT id, name
    FROM idp_users
    WHERE name IS NOT NULL
      AND deleted_at IS NULL
    ORDER BY id
    LIMIT ${NAME_SCAN_LIMIT}
  `);
  return matchedIds(rows, name);
}

async function accountUserIdsByName(
  db: DirectoryDb,
  name: string
): Promise<readonly string[]> {
  const rows = await db.query(sql<DirectoryRow>`
    SELECT user_id AS id, name
    FROM idp_accounts
    WHERE name IS NOT NULL
      AND deleted_at IS NULL
    ORDER BY idp_accounts.id
    LIMIT ${NAME_SCAN_LIMIT}
  `);
  return matchedIds(rows, name);
}
