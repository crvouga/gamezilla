import { resolveSessionReplayAuth } from '@libs/app-root-shared-ts/query-auth';
import {
  type ApiRequestAsyncStore,
  apiRequestAsyncLocalStorage,
} from '@libs/app-root-shared-ts/request-scope';
import { SessionAuth } from '@libs/auth-shared-ts/session-middleware';
import type { AuthServerPort } from '@pkgs/auth-root-shared-ts/auth-server-port';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import {
  createHarnessAdapters,
  type HarnessAdapters,
} from '@pkgs/uuid-shared-ts/harness-adapters';

export const DEVICE = 'f362fe7c-d338-4893-b6f9-6654cc3b746d';

const START_MS = 1_000;

function unused(): never {
  throw new Error('port is not used by session replay auth');
}

const unusedSqlClient: SqlClient = {
  connect: unused,
  disconnect: unused,
  query: unused,
  run: unused,
  transaction: unused,
  prepare: unused,
};

const unusedPorts: Pick<
  ApiRequestAsyncStore,
  'objectStore' | 'kv' | 'secretStore' | 'http'
> = {
  objectStore: {
    get: unused,
    put: unused,
    head: unused,
    delete: unused,
    deleteMany: unused,
    getUri: unused,
    listKeys: unused,
    withPrefix: unused,
  },
  kv: { get: unused, put: unused, zap: unused, tx: unused },
  secretStore: {
    getRequired: unused,
    getOptional: unused,
    getRequiredMany: unused,
    getOptionalMany: unused,
    setSecret: unused,
  },
  http: { fetch: unused },
};

const NO_AUTH_SERVER: AuthServerPort = {
  provider: 'query-auth-fixture',
  verifySessionToken: async () => null,
  getUser: async () => null,
  deleteUser: async () => {},
};

const time: HarnessAdapters = createHarnessAdapters({
  seed: 1,
  startMs: START_MS,
});

class StubSessionAuth extends SessionAuth {
  constructor(
    private readonly resolveStubbedContext: () => Promise<
      Readonly<Record<string, unknown>>
    >
  ) {
    super(NO_AUTH_SERVER, time);
  }

  override resolveAuthContext(): Promise<Readonly<Record<string, unknown>>> {
    return this.resolveStubbedContext();
  }
}

function requestStore(
  resolveAuthContext: () => Promise<Readonly<Record<string, unknown>>>
): ApiRequestAsyncStore {
  return {
    ...unusedPorts,
    sqlClient: unusedSqlClient,
    sessionAuth: new StubSessionAuth(resolveAuthContext),
    clock: time.clock,
    timers: time.timers,
    createId: time.createId,
  };
}

export function resolveWith(
  resolveAuthContext: () => Promise<Readonly<Record<string, unknown>>>,
  headers: HeadersInit = {
    authorization: 'Bearer valid-session',
    'x-anon-id': DEVICE,
  }
) {
  return apiRequestAsyncLocalStorage.run(requestStore(resolveAuthContext), () =>
    resolveSessionReplayAuth(
      new Request('http://example.test/api/query', { headers })
    )
  );
}
