import { assertDatabaseName } from '@pkgs/sql-root-shared-ts/assert-database-name';

function shortId(id: string): string {
  return id.replace(/-/g, '').slice(0, 12);
}

export function resolveSqliteDbName(args: { readonly userId: string }): string {
  const name = `user_${shortId(args.userId)}`;
  assertDatabaseName(name);
  return name;
}

export function getMainSqliteDbName(userId: string | null): string {
  if (userId === null || userId.length === 0) {
    const fallback = 'user_pending';
    assertDatabaseName(fallback);
    return fallback;
  }
  return resolveSqliteDbName({ userId });
}
