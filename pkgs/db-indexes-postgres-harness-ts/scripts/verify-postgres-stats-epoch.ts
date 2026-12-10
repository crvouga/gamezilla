// @io-wall-ok process timers
import { spawnSync } from 'node:child_process';
import { createPostgresPort } from '@pkgs/db-indexes-postgres-shared-ts/create-postgres-port';
import { freePostgresPort } from '@pkgs/postgres-mockingbird-server-ts/free-port';
import { openPgClient } from '@pkgs/sql-client-postgres-server-ts/connect';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { createPostgresDbScope } from '@pkgs/sql-client-root-shared-ts/postgres-db-scope';
import { unsafe } from '@pkgs/sql-root-shared-ts/sql';

const VERSIONS = ['14', '15', '16', '17', '18'] as const;
const INDEX = 'autoidx_notes_0123abcd';
const READY_ATTEMPTS = 60;

function docker(args: readonly string[]): string {
  const result = spawnSync('docker', [...args], { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`docker ${args.join(' ')} failed: ${result.stderr}`);
  }
  return result.stdout.trim();
}

async function connectWhenReady(url: string): Promise<SqlClient> {
  for (let attempt = 0; attempt < READY_ATTEMPTS; attempt++) {
    try {
      const opened = await openPgClient({
        connectionString: url,
        dbScope: createPostgresDbScope('public'),
      });
      await opened.sqlClient.query(unsafe<{ ok: number }>('SELECT 1 AS ok'));
      return opened.sqlClient;
    } catch {
      await new Promise((resolve) => globalThis.setTimeout(resolve, 1000));
    }
  }
  throw new Error(`postgres at ${url} never became ready`);
}

async function epochOf(client: SqlClient): Promise<string | null> {
  const port = createPostgresPort(client, { clock: { now: () => 0 } });
  const row = (await port.readIndexUsage()).find((u) => u.name === INDEX);
  if (row === undefined) throw new Error('index usage row missing');
  return row.epoch;
}

async function resetIndex(client: SqlClient): Promise<void> {
  await client.run(unsafe('SELECT pg_sleep(0.01)'));
  await client.run(
    unsafe(
      `SELECT pg_stat_reset_single_table_counters('${INDEX}'::regclass::oid)`
    )
  );
}

async function checkVersion(version: string): Promise<string> {
  const port = await freePostgresPort();
  const id = docker([
    'run',
    '-d',
    '--rm',
    '-e',
    'POSTGRES_PASSWORD=x',
    '-p',
    `127.0.0.1:${String(port)}:5432`,
    `postgres:${version}-alpine`,
  ]);
  try {
    const client = await connectWhenReady(
      `postgres://postgres:x@127.0.0.1:${String(port)}/postgres`
    );
    await client.run(
      unsafe('CREATE TABLE notes (id text PRIMARY KEY, user_id text)')
    );
    await client.run(unsafe(`CREATE INDEX ${INDEX} ON notes (user_id)`));
    await resetIndex(client);
    const before = await epochOf(client);
    await resetIndex(client);
    const after = await epochOf(client);
    await client.disconnect();
    const tracked = Number(version) >= 15;
    const ok = tracked
      ? before !== null && after !== null && before !== after
      : before === null && after === null;
    if (!ok) {
      throw new Error(
        `postgres ${version}: epoch ${String(before)} → ${String(after)}`
      );
    }
    return tracked
      ? `postgres ${version}: a single-index reset moves the epoch`
      : `postgres ${version}: epoch is null, so usage-based drops are refused`;
  } finally {
    docker(['stop', id]);
  }
}

for (const version of VERSIONS) {
  process.stdout.write(`${await checkVersion(version)}\n`);
}
