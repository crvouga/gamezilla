// regression: people-search-unenforced
import { describe, expect, test } from 'bun:test';
import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { FRIENDS_QUERIES } from '@libs/friends-shared-ts/queries';
import { CASE_NOW_MS, identityFor } from '@libs/permissions-shared-ts/people';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';

async function authorized(person: 'guest' | 'free account'): Promise<boolean> {
  const query = FRIENDS_QUERIES.find((q) => q.name === 'searchProfiles');
  if (query?.authorize === undefined) return true;
  const db = await openConformanceDb(BILLING_TABLES);
  try {
    return await query.authorize(
      {
        db: {
          query: (sql) => db.query(sql as Sql<Record<string, unknown>>),
        },
        env: {
          ...identityFor(person),
          deviceId: 'device',
          now: () => new Date(CASE_NOW_MS),
        },
      },
      { query: 'a' } as never
    );
  } finally {
    await db.disconnect();
  }
}

describe('people search at the server', () => {
  test('a guest is refused', async () => {
    expect(await authorized('guest')).toBe(false);
  });

  test('a signed-in account is answered', async () => {
    expect(await authorized('free account')).toBe(true);
  });
});
