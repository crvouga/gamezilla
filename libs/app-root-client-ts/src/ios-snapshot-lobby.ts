// @io-wall-ok random

import { getMainSqliteDbName } from '@libs/app-root-shared-ts/main-sqlite-db-name';
import {
  DEVICE_ID_KEY,
  LAST_LOCAL_ACCOUNT_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import type { StoredAccount } from '@libs/auth-shared-ts/device-mutation-env';
import { technicalName } from '@libs/product-identity-shared-ts/technical-names';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import {
  createWebSqlClient,
  warmWebSqlClient,
} from '@pkgs/sql-client-sqlite-web-client-ts/web-sql-client';
import { SQLITE_SNAPSHOT_WORKER_URL } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';
import sql, { type Sql } from '@pkgs/sql-root-shared-ts/sql';
import { countValue, iosLobbyFirstCounts } from './ios-lobby-copy';
import {
  bindIosLobbyTap,
  iosLobbyButton,
  renderIosLobby,
  revealIosLobby,
} from './ios-lobby-paint';
import { pageTimers } from './page-timers';

warmWebSqlClient(true);

const timers = pageTimers();

const FULL_APP_DELAY_MS = 45_000;
const STORAGE_RETRY_MS = [50, 100, 200, 400, 800] as const;
const later: { id: unknown } = { id: null };

type CountRow = { readonly n: number | string | bigint | null };

type HostedSql = (
  memberId: string
) => Sql<{ readonly hosted: number | string }>;

type CreateSpace = (
  client: SqlClient,
  identity: StoredAccount
) => Promise<boolean>;

type RememberCounts = (hosted: number, live: number) => void;

export type IosSnapshotLobby = {
  readonly document: Document;
  readonly hydrate: (key: string) => Promise<string | null>;
  readonly write: (key: string, value: string | null) => Promise<void>;
  readonly storageReady: () => boolean;
  readonly rememberCounts: RememberCounts;
  readonly loadFullApp: () => Promise<void>;
  readonly hostedSql: HostedSql;
  readonly createSpace: CreateSpace;
};

type LobbyRun = {
  readonly client: SqlClient;
  readonly identity: StoredAccount;
  readonly root: HTMLElement;
  readonly seen: { hosted: number; live: number };
  readonly loadFullApp: () => Promise<void>;
  readonly hostedSql: HostedSql;
  readonly createSpace: CreateSpace;
  readonly rememberCounts: RememberCounts;
};

function quietLogger(): Logger {
  const logger: Logger = {
    debug() {
      return undefined;
    },
    info() {
      return undefined;
    },
    warn() {
      return undefined;
    },
    error() {
      return undefined;
    },
    child() {
      return logger;
    },
  };
  return logger;
}

function storedText(value: string | null): string | null {
  return value !== null && value.length > 0 ? value : null;
}

function liveSpacesSql() {
  return sql<CountRow>`
    SELECT COUNT(*) AS n
    FROM spaces
    WHERE ended_at IS NULL
      AND deleted_at IS NULL
  `;
}

async function readIdentity(
  hydrate: (key: string) => Promise<string | null>
): Promise<StoredAccount | null> {
  const userRaw = await hydrate(LAST_LOCAL_ACCOUNT_ID_KEY);
  const deviceRaw = await hydrate(DEVICE_ID_KEY);
  const userId = storedText(userRaw);
  const deviceId = storedText(deviceRaw);
  if (userId === null || deviceId === null) return null;
  const tokenRaw = await hydrate(SESSION_TOKEN_KEY);
  return {
    userId,
    deviceId,
    sessionToken: storedText(tokenRaw),
  };
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    timers.setTimeout(() => {
      resolve();
    }, ms);
  });
}

async function whenStorageReady(ready: () => boolean): Promise<boolean> {
  if (ready()) return true;
  for (const waitMs of STORAGE_RETRY_MS) {
    await wait(waitMs);
    if (ready()) return true;
  }
  return false;
}

async function mintIdentity(input: IosSnapshotLobby): Promise<StoredAccount> {
  const deviceId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  await input.write(DEVICE_ID_KEY, deviceId);
  await input.write(LAST_LOCAL_ACCOUNT_ID_KEY, userId);
  return { userId, deviceId, sessionToken: null };
}

async function confirmedIdentity(
  input: IosSnapshotLobby
): Promise<StoredAccount | null> {
  const ready = await whenStorageReady(input.storageReady);
  if (!ready) return null;
  const found = await readIdentity(input.hydrate);
  if (found !== null) return found;
  return mintIdentity(input);
}

function openSnapshot(userId: string): SqlClient {
  return createWebSqlClient(getMainSqliteDbName(userId), {
    timers,
    logger: quietLogger(),
    wipeChannel: technicalName(['opfs', 'wipe']),
    forceLeaderElection: true,
    sqliteWorkerUrl: SQLITE_SNAPSHOT_WORKER_URL,
  });
}

async function lobbyCounts(
  client: SqlClient,
  userId: string,
  hostedSql: HostedSql
): Promise<{ readonly hosted: number; readonly live: number }> {
  const hostedRows = await client.query(hostedSql(userId));
  const liveRows = await client.query(liveSpacesSql());
  const hosted = hostedRows[0];
  const live = liveRows[0];
  return {
    hosted: countValue(hosted?.hosted),
    live: countValue(live?.n),
  };
}

function cancelFullApp(): void {
  timers.clearTimeout(later.id);
  later.id = null;
}

async function handOff(
  client: SqlClient,
  loadFullApp: () => Promise<void>
): Promise<void> {
  await client.disconnect().catch((error: unknown) => {
    console.warn(error);
  });
  await loadFullApp();
}

function scheduleLoad(loadFullApp: () => Promise<void>): void {
  cancelFullApp();
  later.id = timers.setTimeout(() => {
    later.id = null;
    void loadFullApp();
  }, FULL_APP_DELAY_MS);
}

function scheduleFullApp(run: LobbyRun): void {
  cancelFullApp();
  later.id = timers.setTimeout(() => {
    later.id = null;
    void handOff(run.client, run.loadFullApp);
  }, FULL_APP_DELAY_MS);
}

function clipFailure(message: string): string {
  if (message.length === 0) return 'create failed';
  if (message.length > 160) return message.slice(0, 160);
  return message;
}

function failureText(error: unknown): string {
  if (typeof error === 'string') return clipFailure(error);
  if (error instanceof Error) return clipFailure(error.message);
  if (typeof error !== 'object' || error === null) return 'create failed';
  if (!('message' in error)) return 'create failed';
  const message = Reflect.get(error, 'message');
  return typeof message === 'string' ? clipFailure(message) : 'create failed';
}

function showFailure(
  run: LobbyRun,
  button: HTMLButtonElement,
  message: string
): void {
  button.disabled = false;
  const current = run.root.querySelector('p[data-lobby-line="failure"]');
  const line =
    current instanceof HTMLParagraphElement
      ? current
      : run.root.ownerDocument.createElement('p');
  line.dataset['lobbyLine'] = 'failure';
  line.textContent = message;
  if (current === null) run.root.append(line);
  scheduleFullApp(run);
}

function lobbyRun(
  input: IosSnapshotLobby,
  client: SqlClient,
  identity: StoredAccount,
  root: HTMLElement
): LobbyRun {
  return {
    client,
    identity,
    root,
    seen: { hosted: 0, live: 0 },
    loadFullApp: input.loadFullApp,
    hostedSql: input.hostedSql,
    createSpace: input.createSpace,
    rememberCounts: input.rememberCounts,
  };
}

const ui = {
  showBack(run: LobbyRun): void {
    run.root.replaceChildren();
    const button = run.root.ownerDocument.createElement('button');
    button.type = 'button';
    button.textContent = 'Back';
    button.addEventListener('click', () => {
      void ui.showSaved(run);
    });
    run.root.append(button);
  },
  async showSaved(run: LobbyRun): Promise<void> {
    try {
      await publishCounts(run);
    } catch (error: unknown) {
      console.warn(error);
      scheduleFullApp(run);
    }
  },
  noteCreated(run: LobbyRun): void {
    run.seen.hosted += 1;
    run.seen.live += 1;
    run.rememberCounts(run.seen.hosted, run.seen.live);
  },
  afterCreate(
    run: LobbyRun,
    button: HTMLButtonElement,
    created: boolean
  ): void {
    if (!created) {
      showFailure(run, button, 'create returned false');
      return;
    }
    ui.noteCreated(run);
    ui.showBack(run);
  },
  startCreate(run: LobbyRun, button: HTMLButtonElement): void {
    button.disabled = true;
    cancelFullApp();
    void run
      .createSpace(run.client, run.identity)
      .then((created) => ui.afterCreate(run, button, created))
      .catch((error: unknown) => {
        console.warn(error);
        showFailure(run, button, failureText(error));
      });
  },
  bindCreate(run: LobbyRun, button: HTMLButtonElement): boolean {
    return bindIosLobbyTap(() => {
      ui.startCreate(run, button);
    });
  },
};

function createStarted(root: HTMLElement): boolean {
  const button = iosLobbyButton(root);
  return button !== null && button.disabled;
}

function seedSeen(run: LobbyRun): void {
  const injected = globalThis.__iosLobbyCounts;
  if (typeof injected !== 'string' || injected.length === 0) return;
  const counts = iosLobbyFirstCounts([], injected);
  if (counts === null) return;
  run.seen.hosted = counts.hosted;
  run.seen.live = counts.live;
}

async function publishCounts(run: LobbyRun): Promise<void> {
  const counts = await lobbyCounts(
    run.client,
    run.identity.userId,
    run.hostedSql
  );
  if (createStarted(run.root)) return;
  run.seen.hosted = counts.hosted;
  run.seen.live = counts.live;
  run.rememberCounts(counts.hosted, counts.live);
  const button = renderIosLobby(run.root, counts.hosted, counts.live);
  revealIosLobby(run.root);
  if (!ui.bindCreate(run, button)) scheduleFullApp(run);
}

function keepLobby(run: LobbyRun): void {
  const button = iosLobbyButton(run.root);
  if (button !== null && ui.bindCreate(run, button)) return;
  scheduleFullApp(run);
}

async function showLobby(
  input: IosSnapshotLobby,
  identity: StoredAccount
): Promise<void> {
  const root = input.document.getElementById('root');
  if (root === null) throw new Error('#root element missing from index.html');
  const client = openSnapshot(identity.userId);
  const run = lobbyRun(input, client, identity, root);
  const button = iosLobbyButton(root);
  if (button !== null) seedSeen(run);
  if (button !== null && ui.bindCreate(run, button)) return;
  try {
    await client.connect();
    if (createStarted(root)) return;
    await publishCounts(run);
  } catch (error: unknown) {
    console.warn(error);
    keepLobby(run);
  }
}

export async function openIosSnapshotLobby(
  input: IosSnapshotLobby
): Promise<void> {
  try {
    const identity = await confirmedIdentity(input);
    if (identity === null) {
      scheduleLoad(input.loadFullApp);
      return;
    }
    await showLobby(input, identity);
  } catch (error: unknown) {
    console.warn(error);
    scheduleLoad(input.loadFullApp);
  }
}
