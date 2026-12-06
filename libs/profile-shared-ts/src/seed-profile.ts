import { contentRulesIn } from '@libs/moderation-shared-ts/mutation-content';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import type {
  MutationDb,
  MutationEnv,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';

import { generateRandomUsername } from './username-generator';

const PROFILE_SEED_USERNAME_ATTEMPTS = 8;

export async function seedProfile(
  tx: MutationDb,
  env: MutationEnv,
  avatarConfig: string
): Promise<void> {
  const profileId = env.actorId;
  const existing = await tx.query(sql<{ one: number }>`
    SELECT 1 AS one FROM profile WHERE id = ${profileId} LIMIT 1
  `);
  if (existing.length > 0) return;
  const now = env.now().toISOString();
  const rules = contentRulesIn(env);
  const candidates = Array.from(
    { length: PROFILE_SEED_USERNAME_ATTEMPTS },
    (_, attempt) =>
      generateRandomUsername(rules, `${profileId}:seed:${attempt}`)
  );
  const takenRows = await tx.query(sql<{ username_norm: string }>`
    SELECT username_norm
    FROM profile
    WHERE username_norm IN (${join(candidates.map((c) => c.toLowerCase()))})
      AND username_norm <> ''
  `);
  const taken = new Set(takenRows.map((row) => row.username_norm));
  const username = candidates.find((c) => !taken.has(c.toLowerCase())) ?? '';
  if (username.length === 0) {
    throw new MutationError(
      'USERNAME_TAKEN',
      'Could not assign a unique username.'
    );
  }
  await tx.run(sql`
    INSERT INTO profile (id, created_at, username, username_norm, avatar_config)
    VALUES (
      ${profileId},
      ${now},
      ${username},
      ${username.toLowerCase()},
      ${avatarConfig}
    )
    ON CONFLICT (id) DO NOTHING
  `);
}
