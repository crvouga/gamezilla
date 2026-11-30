import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

export type DatabaseSeederContext = {
  readonly sqlClient: SqlClient;
  readonly logger: Logger;
};

export interface DatabaseSeeder {
  seed(ctx: DatabaseSeederContext): Promise<void>;
}
