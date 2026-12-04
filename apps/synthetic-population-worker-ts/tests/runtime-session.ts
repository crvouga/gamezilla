import { ManagedSession } from '@apps/synthetic-population-worker-ts/managed-session';
import {
  type SessionWorker,
  typedSessionWorker,
} from '@apps/synthetic-population-worker-ts/session-worker';
import { reconcileCheckpoint } from '@libs/synthetic-population-shared-ts/config';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { createIsolatedWorker } from '@pkgs/os-server-ts/wall-isolated-worker';
import type { runtimeBackend } from './runtime-backend';
import { pollUntil } from './runtime-poll';

type Backend = Awaited<ReturnType<typeof runtimeBackend>>;
type RealmGame = {
  readonly policySeed: string;
  readonly entry: 'runtime-session-entry.ts' | 'runtime-pong-session-entry.ts';
};
const CHESS_REALM: RealmGame = {
  policySeed: 'native-paired-chess-1',
  entry: 'runtime-session-entry.ts',
};

async function claimAssignment(
  backend: Backend,
  workerId: string,
  policySeed: string
) {
  const response = await backend.rpc.claim.$post({ json: { workerId } });
  const { assignment: stored } = await response.json();
  if (stored === null)
    throw new Error('An application instance was not assigned');
  if (stored.registered) return stored;
  return {
    ...stored,
    checkpoint: {
      ...reconcileCheckpoint(
        stored.checkpoint,
        backend.wall.clock.now(),
        policySeed
      ),
      policySeed,
    },
  };
}

function authenticationSignal(realm: SessionWorker): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let lastError: string | null = null;
    realm.subscribe((message) => {
      if (message.type === 'checkpoint' && message.error)
        lastError = message.error;
      if (message.type === 'authenticated') resolve();
      if (message.type === 'closed')
        reject(
          new Error(lastError ?? 'The application closed before authentication')
        );
    });
    realm.onError((error) => reject(new Error(error)));
  });
}

export async function runtimeSession(
  backend: Backend,
  workerId: string,
  version = 'realm-test',
  realmGame: RealmGame = CHESS_REALM
) {
  const assignment = await claimAssignment(
    backend,
    workerId,
    realmGame.policySeed
  );
  const realm = typedSessionWorker(
    createIsolatedWorker(
      new URL(`./${realmGame.entry}`, import.meta.url),
      ['@pkgs/bun-test-solid-client-ts/register'],
      { VITE_TEST_HOOKS: '0' }
    )
  );
  const authenticated = authenticationSignal(realm);
  let renewal: ReturnType<typeof backend.wall.timers.setInterval>;
  const stopRenewing = () => backend.wall.timers.clearInterval(renewal);
  const signInLinks: string[] = [];
  const thread: SessionWorker = {
    ...realm,
    post: (value) => {
      if (value.type === 'sign-in-link' && value.link !== null)
        signInLinks.push(value.link);
      realm.post(value);
    },
  };
  const session = new ManagedSession(assignment, version, {
    ...backend.wall,
    rpc: backend.rpc,
    thread,
    log: createNoopLogger(),
    onClose: stopRenewing,
  });
  let renewing = false;
  renewal = backend.wall.timers.setInterval(() => {
    if (renewing) return;
    renewing = true;
    void session
      .renew(false)
      .catch(() => session.abort())
      .finally(() => {
        renewing = false;
      });
  }, 5_000);
  session.start(backend.origin);
  return {
    session,
    authenticated,
    assignment,
    realm,
    stopRenewing,
    signInLinks,
  };
}

export async function runtimeHeartbeat(
  backend: Backend,
  workerId: string,
  version: string
) {
  const response = await backend.rpc.heartbeat.$post({
    json: {
      workerId,
      version,
      capacity: 2,
      draining: false,
      memoryBytes: null,
      cpuMilliseconds: null,
      leaseFailures: 0,
    },
  });
  if (response.status !== 200) throw new Error('Worker heartbeat failed');
}

export async function awaitRuntimeUsers(
  backend: Backend,
  predicate: (
    users: Awaited<ReturnType<Backend['repository']['users']>>
  ) => boolean | Promise<boolean>,
  timeoutMs = 15_000
) {
  const found = await pollUntil(
    backend.wall,
    { timeoutMs, intervalMs: 10 },
    async () => {
      const users = await backend.repository.users();
      return (await predicate(users)) ? users : undefined;
    }
  );
  if (found !== null) return found;
  const users = await backend.repository.users();
  throw new Error(
    `The application instances did not reach the expected state: ${JSON.stringify(users.map((user) => ({ activity: user.activity, error: user.last_error, action: user.last_action })))}; matchmaking: ${JSON.stringify(await backend.matchmakingDiagnostics())}`
  );
}
