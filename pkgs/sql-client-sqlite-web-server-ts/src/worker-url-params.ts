import { SQLITE_WORKER_FLAGS } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';

export const SQLITE_WORKER_URL_PARAMS = new RegExp(
  `^(${SQLITE_WORKER_FLAGS.join('|')})$`
);
