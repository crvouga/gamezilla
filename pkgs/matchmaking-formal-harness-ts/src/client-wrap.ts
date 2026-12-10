import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

export type ClientWrap = (client: SqlClient) => SqlClient;
