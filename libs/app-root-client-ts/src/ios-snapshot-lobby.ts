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
import { countValue, iosLobbyLabels } from './ios-lobby-copy';
import { pageTimers } from './page-timers';

warmWebSqlClient(true);

const timers = pageTimers();

const FULL_APP_DELAY_MS = 45_000;
const NEW_SPACE = 'New space';
const later: { id: unknown } = { id: null };

type CountRow = { readonly n: number | string | bigint | null };

type HostedSql = (
  memberId: string
) => Sql<{ readonly hosted: number | string }>;

type CreateSpace = (
  client: SqlClient,
  identity: StoredAccount
) => Promise<boolean>;

export type IosSnapshotLobby = {
  readonly document: Document;
  readonly hydrate: (key: string) => Promise<string | null>;
  readonly loadFullApp: () => Promise<void>;
  readonly hostedSql: HostedSql;
  readonly createSpace: CreateSpace;
};

type LobbyRun = {
  readonly client: SqlClient;
  readonly identity: StoredAccount;
  readonly root: HTMLElement;
  readonly loadFullApp: () => Promise<void>;
  readonly hostedSql: HostedSql;
  readonly createSpace: CreateSpace;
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

function appendLine(root: HTMLElement, text: string | null): void {
  if (text === null) return;
  const line = root.ownerDocument.createElement('p');
  line.textContent = text;
  root.append(line);
}

function placeLobby(
  root: HTMLElement,
  hosted: number,
  live: number
): HTMLButtonElement {
  const labels = iosLobbyLabels(hosted, live);
  root.replaceChildren();
  const button = root.ownerDocument.createElement('button');
  button.type = 'button';
  button.textContent = NEW_SPACE;
  root.append(button);
  appendLine(root, labels.hosting);
  appendLine(root, labels.empty);
  return button;
}

function reveal(root: HTMLElement): void {
  root.style.padding = '24px';
  root.style.fontFamily = 'var(--ui-font-system, system-ui, sans-serif)';
  root.style.color = 'var(--ui-color-text, CanvasText)';
  root.ownerDocument.querySelector('[data-startup-shell]')?.remove();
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

function scheduleFullApp(run: LobbyRun): void {
  cancelFullApp();
  later.id = timers.setTimeout(() => {
    later.id = null;
    void handOff(run.client, run.loadFullApp);
  }, FULL_APP_DELAY_MS);
}

const ui = {
  showBack(run: LobbyRun): void {
    run.root.replaceChildren();
    const button = run.root.ownerDocument.createElement('button');
    button.type = 'button';
    button.textContent = 'Back';
    button.addEventListener('click', () => {
      void ui.showSaved(run).catch((error: unknown) => {
        console.warn(error);
        void handOff(run.client, run.loadFullApp);
      });
    });
    run.root.append(button);
  },
  async showSaved(run: LobbyRun): Promise<void> {
    const counts = await lobbyCounts(
      run.client,
      run.identity.userId,
      run.hostedSql
    );
    ui.bindCreate(run, placeLobby(run.root, counts.hosted, counts.live));
    scheduleFullApp(run);
  },
  afterCreate(
    run: LobbyRun,
    button: HTMLButtonElement,
    created: boolean
  ): void {
    if (!created) {
      button.disabled = false;
      scheduleFullApp(run);
      return;
    }
    ui.showBack(run);
  },
  bindCreate(run: LobbyRun, button: HTMLButtonElement): void {
    button.addEventListener('click', () => {
      button.disabled = true;
      cancelFullApp();
      void run
        .createSpace(run.client, run.identity)
        .then((created) => ui.afterCreate(run, button, created))
        .catch((error: unknown) => {
          console.warn(error);
          button.disabled = false;
          scheduleFullApp(run);
        });
    });
  },
};

async function paintLobby(
  input: IosSnapshotLobby,
  client: SqlClient,
  identity: StoredAccount
): Promise<void> {
  await client.connect();
  const counts = await lobbyCounts(client, identity.userId, input.hostedSql);
  const root = input.document.getElementById('root');
  if (root === null) throw new Error('#root element missing from index.html');
  const run: LobbyRun = {
    client,
    identity,
    root,
    loadFullApp: input.loadFullApp,
    hostedSql: input.hostedSql,
    createSpace: input.createSpace,
  };
  const button = placeLobby(root, counts.hosted, counts.live);
  reveal(root);
  ui.bindCreate(run, button);
  scheduleFullApp(run);
}

export async function openIosSnapshotLobby(
  input: IosSnapshotLobby
): Promise<void> {
  const identity = await readIdentity(input.hydrate);
  if (identity === null) {
    await input.loadFullApp();
    return;
  }
  const client = openSnapshot(identity.userId);
  try {
    await paintLobby(input, client, identity);
  } catch (error: unknown) {
    console.warn(error);
    await handOff(client, input.loadFullApp);
  }
}
