import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startProcess } from '@pkgs/os-server-ts/streaming-process';
import { runtimeBackend } from './runtime-backend';
import { awaitRuntimeUsers } from './runtime-session';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));

/** The package's own `start` script, as a machine runs it: `bun <flags> <entry>`. */
function startCommand(): readonly string[] {
  const manifest = JSON.parse(
    readFileSync(`${PACKAGE}package.json`, 'utf8')
  ) as { scripts: { start: string } };
  const [runtime, ...args] = manifest.scripts.start.split(' ');
  expect(runtime).toBe('bun');
  return args;
}

// regression: synthetic-population-worker-implicit-tsconfig
test('the worker, started by its own start command, takes a Synthetic User through its space to looking for an opponent', async () => {
  const backend = await runtimeBackend(1);
  const worker = startProcess({
    command: process.execPath,
    args: startCommand(),
    cwd: PACKAGE,
    env: {
      ...process.env,
      POPULATION_API_ORIGIN: backend.origin,
      POPULATION_WORKER_TOKEN: backend.workerToken,
      POPULATION_CAPACITY: '1',
      POPULATION_SHUTDOWN_MS: '1000',
      SECRETS_ENV: 'local',
      DEPLOYMENT_VERSION: 'start-command',
      PORT: '0',
    },
  });
  worker.stdout.resume();
  worker.stderr.resume();
  const seen = async () => {
    const [user] = await backend.repository.users();
    if (user === undefined) return [];
    const timeline = await backend.repository.events(user.id);
    return timeline.map((event) => event.event).reverse();
  };
  try {
    await awaitRuntimeUsers(
      backend,
      async () => {
        const events = await seen();
        // Hosting a space is not enough: its screen must work for it to go on.
        return (
          events.includes('CreatedSpace') &&
          events.includes('EnteredMatchmaking')
        );
      },
      45_000
    ).catch(async (error: unknown) => {
      throw new Error(
        `The Synthetic User never looked for an opponent from its space; it did: ${(await seen()).filter((event) => event !== 'UiDriverAction').join(', ')}`,
        { cause: error }
      );
    });
    const [user] = await backend.repository.users();
    expect(user?.last_error).toBeNull();
  } finally {
    worker.terminate();
    // A worker that does not stop when asked is ended, never waited on.
    const forced = backend.wall.timers.setTimeout(() => worker.stop(), 5_000);
    await worker.completed;
    backend.wall.timers.clearTimeout(forced);
    await backend.close();
  }
}, 90_000);
