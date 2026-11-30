import {
  type PlatformPackSet,
  SeedPlatformPacks,
} from '@libs/game-puzzle-server-ts/seed-platform-packs';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

const PACKS_SEEDED_AT = Date.UTC(2026, 0, 1);

export async function seedHarnessPacks(
  sqlClient: SqlClient,
  sets: readonly PlatformPackSet[]
): Promise<void> {
  await new SeedPlatformPacks(sqlClient, {
    clock: { now: () => PACKS_SEEDED_AT },
    logger: createNoopLogger(),
    pubsub: null,
  }).run(sets);
}
