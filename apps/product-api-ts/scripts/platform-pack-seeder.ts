import { seedPlatformPacks } from '@libs/runtime-server-ts/seed-platform-packs';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type {
  DatabaseSeeder,
  DatabaseSeederContext,
} from '@pkgs/db-migrate-shared-ts/database-seeder';

export class PlatformPackSeeder implements DatabaseSeeder {
  constructor(private readonly clock: Clock) {}

  seed(ctx: DatabaseSeederContext): Promise<void> {
    return seedPlatformPacks({
      sqlClient: ctx.sqlClient,
      logger: ctx.logger,
      clock: this.clock,
    });
  }
}
