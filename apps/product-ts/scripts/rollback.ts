#!/usr/bin/env bun
// @io-wall-ok — rollback CLI entry.
/**
 * Sends all of the application Worker's traffic back to an earlier version,
 * without building anything:
 *
 *   SECRETS_ENV=prd bun run libs/secrets-server-ts/scripts/secrets-run.ts -- \
 *     bun run apps/product-ts/scripts/rollback.ts [<version-id>]
 *
 * With no id it picks the version live before the current one. Release's
 * `rollback` dispatch runs this.
 */
import { join } from 'node:path';
import { rollbackAppWorker } from '@libs/infra-server-ts/worker-deploy';
import { ok } from '@libs/secrets-server-ts/fmt';

const requested = process.argv[2]?.trim();
const versionId = await rollbackAppWorker({
  appDir: join(import.meta.dirname, '..'),
  ...(requested ? { versionId: requested } : {}),
});
ok('Application Worker', `rolled back to version ${versionId}`);
