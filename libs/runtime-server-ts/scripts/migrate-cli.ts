// @io-wall-ok
// @api-wall-ok
/**
 * CLI entry for root `bun run db:migrate` and Release's migrate phases
 * (`--phase=schema` before go-live, `--phase=indexes` beside it).
 * Tests/CI boot `@pkgs/postgres-mockingbird-server-ts` then migrate via `@libs/runtime`.
 */

import { migratePostgresApp } from '@libs/runtime-server-ts/migrate';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';

const wait = process.argv.includes('--wait');
const databaseUrlFlag = process.argv.find((arg) =>
  arg.startsWith('--database-url=')
);
const databaseUrl = databaseUrlFlag?.slice('--database-url='.length);
const phaseFlag = process.argv.find((arg) => arg.startsWith('--phase='));
const phase = phaseFlag?.slice('--phase='.length) ?? 'all';
assert.ok(
  phase === 'all' ||
    phase === 'schema' ||
    phase === 'indexes' ||
    phase === 'packs',
  'api:db:migrate: --phase is all, schema, indexes or packs',
  { phase }
);

await migratePostgresApp(
  databaseUrl === undefined ? { wait, phase } : { wait, phase, databaseUrl }
).catch((error: unknown) => {
  assert.fail('api:db:migrate failed', { error });
});
