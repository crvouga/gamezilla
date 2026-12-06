import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { retrySqlBounded } from '@pkgs/sql-root-shared-ts/sql-batches';
import type {
  ContentRules,
  MutationDb,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';

import { generateRandomUsername } from './username-generator';

const MAX_USERNAME_ASSIGN_ATTEMPTS = 8;

export async function assignUniqueUsernameIfEmpty(
  tx: MutationDb,
  profileId: string,
  rules: ContentRules
): Promise<void> {
  const current = await tx.query(sql<{ username: string | null }>`
    SELECT username
    FROM profile
    WHERE id = ${profileId}
    LIMIT 1
  `);
  const existing = current[0]?.username;
  if (typeof existing === 'string' && existing.length > 0) {
    return;
  }

  const candidates = Array.from(
    { length: MAX_USERNAME_ASSIGN_ATTEMPTS },
    (_, attempt) => generateRandomUsername(rules, `${profileId}:${attempt}`)
  );
  const takenRows = await tx.query(sql<{ username_norm: string }>`
    SELECT username_norm
    FROM profile
    WHERE username_norm IN (${join(candidates.map((c) => c.toLowerCase()))})
      AND username_norm <> ''
  `);
  const taken = new Set(takenRows.map((row) => row.username_norm));
  const free = candidates.filter((c) => !taken.has(c.toLowerCase()));

  const assigned = await retrySqlBounded(
    Math.max(1, free.length),
    async (i) => {
      const username = free[i];
      if (username === undefined) return { done: true, value: false };
      await tx.run(sql`
      UPDATE profile
      SET username = ${username}, username_norm = ${username.toLowerCase()}
      WHERE id = ${profileId}
        AND (username = '' OR username IS NULL)
    `);
      const after = await tx.query(sql<{ username: string | null }>`
      SELECT username
      FROM profile
      WHERE id = ${profileId}
      LIMIT 1
    `);
      const value = after[0]?.username;
      return typeof value === 'string' && value.length > 0
        ? { done: true, value: true }
        : { done: false };
    }
  );

  if (assigned === true) return;

  throw new MutationError(
    'USERNAME_TAKEN',
    'Could not assign a unique username.'
  );
}
