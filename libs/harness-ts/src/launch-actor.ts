import { readEmbeddedHref } from '@libs/app-root-shared-ts/embedded-href';
import {
  DEVICE_ID_KEY,
  LAST_LOCAL_ACCOUNT_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { hostLimit } from '@pkgs/gherkin-shared-ts/registry';
import type { HarnessSystemSnapshot } from '@pkgs/harness-console-shared-ts/system-snapshot';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import {
  executeSqlStatements,
  type SqlStatement,
} from '@pkgs/sql-client-root-shared-ts/statements';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import type { MultiAppSolidDomSession } from '@pkgs/ui-testing-solid-dom-client-ts/multi-app-solid-dom-session';
import { createSolidDomDriver } from '@pkgs/ui-testing-solid-dom-client-ts/solid-dom-driver';
import { type MemoryHistoryAdapter, memoryHistory } from '@solidjs/router';
import { createSignal } from 'solid-js';
import type { ActorBrowserStorage } from './actor-browser-storage';
import { createBrowserNavigation } from './browser-navigation';
import type { Harness } from './create-harness';
import { inProcessDevice, webviewDevice } from './device-probes';
import type {
  ActorExternalPagePort,
  ActorNetworkPort,
  HarnessActor,
} from './harness';
import { inProcessCheckpoint } from './in-process-checkpoint';
import { inProcessMutations } from './in-process-mutations';
import { injectWebViewSnapshotAuth } from './inject-webview-snapshot-auth';
import type { ProductUi } from './ports';
import { HARNESS_PRIMARY_SERVER_ID } from './server-nodes';
import { solidActorRoot } from './solid-actor-root';
import { createHarnessWaitPump } from './wait-pump';
import { webviewAppBuild } from './webview-app-build';
import { webviewCheckpoint } from './webview-checkpoint';
import { webviewLocalSql, webviewSqlStatements } from './webview-local-sql';
import { webviewMutations } from './webview-mutations';

export type ActorEntry = {
  readonly handle: HarnessActor;
  readonly raw: Driver;
  readonly closeResources: () => Promise<void>;
};

async function createSolidDomClientDriver(args: {
  readonly harness: Harness;
  readonly id: string;
  readonly session: MultiAppSolidDomSession;
  readonly runFor: (durationMs: number) => Promise<void>;
  readonly history: MemoryHistoryAdapter;
  readonly viewport: { width: number; height: number };
  readonly shortcutsActive: () => boolean;
}): Promise<Driver> {
  const live = await args.harness.spawnClient(args.id);
  const pump = createHarnessWaitPump({
    scheduler: args.harness.scheduler,
    runFor: args.runFor,
  });
  return createSolidDomDriver({
    clock: wallClock,
    pump,
    harness: {
      mount: async () => {
        const app = args.session.mountActor(
          args.id,
          solidActorRoot({
            live,
            browser: args.harness.browser(args.id),
            history: args.history,
            viewport: args.viewport,
            shortcutsActive: args.shortcutsActive,
          })
        );
        await args.runFor(0);
        return app;
      },
    },
  });
}

async function actorHistory(
  harness: Harness,
  id: string,
  initialPath?: string
): Promise<MemoryHistoryAdapter> {
  const history = memoryHistory();
  const href =
    initialPath ?? (await readEmbeddedHref((await harness.client(id)).kv));
  if (href !== null) history.set({ value: href, replace: true });
  return history;
}

function reactiveViewport(runFor: (ms: number) => Promise<void>) {
  const [size, updateSize] = createSignal({ width: 390, height: 844 });
  const viewport = {
    get width() {
      return size().width;
    },
    get height() {
      return size().height;
    },
  };
  const changeViewport = async (next: { width: number; height: number }) => {
    updateSize(next);
    await runFor(0);
  };
  return { viewport, changeViewport };
}

export type ActorOfflineState = {
  readonly get: () => boolean;
  readonly set: (offline: boolean) => void;
};

type LaunchActorBase = {
  readonly id: string;
  readonly initialPath?: string | undefined;
  readonly snapshot?: HarnessSystemSnapshot;
  readonly offlineState?: ActorOfflineState;
  readonly relaunchAfterRestore?: (path?: string) => Promise<void>;
};

type SolidLaunchArgs = LaunchActorBase & {
  readonly ui: Extract<ProductUi, { kind: 'solid-dom' }>;
  readonly harness: Harness;
};

type LaunchActorArgs = LaunchActorBase & {
  readonly ui: ProductUi;
  readonly harness: Harness;
  readonly browserStorage?: ActorBrowserStorage;
};

type DeviceBrowserView = Awaited<
  ReturnType<ActorBrowserStorage['browser']['open']>
>['view'];

type WebviewView = Pick<
  DeviceBrowserView,
  'documentControls' | 'readyDocument' | 'loadedUrl' | 'navigate' | 'resize'
> & {
  readonly evaluate: (script: string) => Promise<unknown>;
  readonly setOffline?: (offline: boolean) => Promise<boolean>;
};

export type WebviewBrowserStorage = {
  readonly reopenPath?: string | undefined;
  readonly dataStore: ActorBrowserStorage['dataStore'];
  readonly browser: {
    readonly open: (options: {
      readonly initialUrl: string;
      readonly actorId: string;
      readonly dataStore: ActorBrowserStorage['dataStore'];
    }) => Promise<{
      readonly view: WebviewView;
      readonly driver: Driver;
      readonly close: () => Promise<void>;
    }>;
  };
};

export type WebviewLaunchArgs = LaunchActorBase & {
  readonly ui: Extract<ProductUi, { kind: 'bun-webview' }>;
  readonly harness: Pick<Harness, 'appBuilds' | 'clientNamespace'>;
  readonly browserStorage?: WebviewBrowserStorage;
};

function storedWebviewValue(view: WebviewView, key: string) {
  return async () => {
    const value = await view.evaluate(
      `localStorage.getItem(${JSON.stringify(key)})`
    );
    return typeof value === 'string' ? value : null;
  };
}

function webviewNetworkPort(
  view: WebviewView,
  offlineState?: ActorOfflineState
): ActorNetworkPort {
  let localOffline = offlineState?.get() ?? false;
  const read = (): boolean => offlineState?.get() ?? localOffline;
  const write = (next: boolean): void => {
    localOffline = next;
    offlineState?.set(next);
  };
  const apply = async (next: boolean): Promise<void> => {
    const supported = view.setOffline ? await view.setOffline(next) : false;
    if (!supported) {
      throw hostLimit(
        'this browser host cannot emulate offline network conditions'
      );
    }
    write(next);
  };
  return {
    cut: () => apply(true),
    restore: () => apply(false),
    isOffline: read,
  };
}

function webviewExternalPagePort(
  view: WebviewView,
  webOrigin: string,
  openLink: (path: string) => Promise<void>
): ActorExternalPagePort {
  const appOrigin = new URL(webOrigin).origin;
  const externalUrl = async (): Promise<string | null> => {
    const href = await view.loadedUrl();
    if (!URL.canParse(href)) return null;
    return new URL(href).origin === appOrigin ? null : href;
  };
  return {
    isOpen: async () => (await externalUrl()) !== null,
    currentUrl: externalUrl,
    close: () => openLink('/'),
  };
}

function inProcessExternalPagePort(
  harness: Harness,
  actorId: string
): ActorExternalPagePort {
  return {
    isOpen: () => Promise.resolve(harness.browser(actorId).tab() !== null),
    currentUrl: () => Promise.resolve(harness.browser(actorId).address()),
    close: () => {
      harness.browser(actorId).close();
      return Promise.resolve();
    },
  };
}
function activeHarnessServerIds(harness: Harness): readonly string[] {
  const ids = harness.serverIds();
  return ids.length > 0 ? ids : [HARNESS_PRIMARY_SERVER_ID];
}

function inProcessNetworkPort(
  harness: Harness,
  actorId: string
): ActorNetworkPort {
  return {
    cut: () => {
      for (const serverId of activeHarnessServerIds(harness)) {
        harness.session.network.partition(serverId, actorId);
        harness.partition(serverId, actorId);
      }
      harness.loadBalancer.requests.dropHeld(actorId);
      return Promise.resolve();
    },
    restore: () => {
      for (const serverId of activeHarnessServerIds(harness)) {
        harness.session.network.heal(serverId, actorId);
        harness.heal(serverId, actorId);
      }
      return Promise.resolve();
    },
    isOffline: () =>
      activeHarnessServerIds(harness).every((serverId) =>
        harness.session.network.isPartitioned(serverId, actorId)
      ),
  };
}

function webviewPageActions(
  view: WebviewView,
  webOrigin: string,
  appBuild: ReturnType<typeof webviewAppBuild>
) {
  const openLink = async (path: string) => {
    await view.navigate(`${webOrigin}${path}`);
    await appBuild.apply();
  };
  const currentPath = async () =>
    String(
      await view.evaluate('location.pathname + location.search + location.hash')
    );
  const setViewport = (size: { width: number; height: number }) =>
    view.resize(size.width, size.height);
  return { openLink, currentPath, setViewport };
}

async function startWebviewPage(
  args: WebviewLaunchArgs,
  page: {
    readonly raw: Driver;
    readonly view: WebviewView;
    readonly initialUrl: string;
    readonly appBuild: ReturnType<typeof webviewAppBuild>;
  },
  closeResources: () => Promise<void>
): Promise<void> {
  try {
    await page.raw.launch();
    if (args.snapshot !== undefined) {
      await injectWebViewSnapshotAuth({
        view: page.view,
        actorId: args.id,
        snapshot: args.snapshot,
        namespace: args.harness.clientNamespace(args.id),
        url: page.initialUrl,
      });
    }
    await page.appBuild.apply();
    if (args.offlineState?.get() === true) {
      await page.view.setOffline?.(true);
    }
  } catch (error) {
    await closeResources();
    throw error;
  }
}

async function launchWebview(args: WebviewLaunchArgs) {
  const webOrigin = args.ui.webOrigin;
  if (args.browserStorage === undefined)
    throw new Error('Browser devices require persistent device storage');
  const { dataStore, reopenPath } = args.browserStorage;
  const initialUrl = webOrigin + (args.initialPath ?? reopenPath ?? '/');
  const browser = await args.browserStorage.browser.open({
    initialUrl,
    actorId: args.id,
    dataStore,
  });
  const view = browser.view;
  const device = webviewDevice(view);
  const raw = browser.driver;
  const pageSql = webviewLocalSql(view);
  const appBuild = webviewAppBuild(view, args.harness.appBuilds, args.id);
  const closeResources = async () => {
    appBuild.stop();
    await browser.close();
  };
  const { openLink, currentPath, setViewport } = webviewPageActions(
    view,
    webOrigin,
    appBuild
  );
  await startWebviewPage(
    args,
    { raw, view, initialUrl, appBuild },
    closeResources
  );
  return {
    raw,
    localSql: () => pageSql,
    browser: {
      ...createBrowserNavigation({
        readUrl: view.loadedUrl,
        clock: wallClock,
        timers: wallTimers,
      }),
      readyDocument: view.readyDocument,
      documentControls: view.documentControls,
    },
    externalPage: webviewExternalPagePort(view, webOrigin, openLink),
    checkpoint: webviewCheckpoint(view, openLink),
    executeStatements: webviewSqlStatements(view),
    mutations: webviewMutations(view),
    closeResources,
    openLink,
    currentPath,
    setViewport,
    device,
    network: webviewNetworkPort(view, args.offlineState),
    sessionToken: storedWebviewValue(view, SESSION_TOKEN_KEY),
    deviceId: storedWebviewValue(view, DEVICE_ID_KEY),
    memberId: storedWebviewValue(view, LAST_LOCAL_ACCOUNT_ID_KEY),
  };
}

function storedHarnessValue(harness: Harness, id: string, key: string) {
  return async () => {
    const value = (await harness.client(id)).secureStorage.getValue(key);
    return typeof value === 'string' ? value : null;
  };
}

function inProcessActorPorts(
  harness: Harness,
  id: string,
  hooks: {
    readonly currentPath: () => Promise<string>;
    readonly relaunchAfterRestore?: (path?: string) => Promise<void>;
  }
) {
  const stored = (key: string) => storedHarnessValue(harness, id, key);
  return {
    localSql: () => harness.clientSql(id)?.sqlClient ?? null,
    executeStatements: async (statements: readonly SqlStatement[]) => {
      const db = harness.clientSql(id)?.sqlClient;
      if (db === undefined)
        throw new Error(`Device ${id} database unavailable`);
      return executeSqlStatements(db, statements);
    },
    network: inProcessNetworkPort(harness, id),
    externalPage: inProcessExternalPagePort(harness, id),
    checkpoint: inProcessCheckpoint(harness, id, hooks),
    mutations: inProcessMutations(harness, id),
    sessionToken: stored(SESSION_TOKEN_KEY),
    deviceId: stored(DEVICE_ID_KEY),
    memberId: stored(LAST_LOCAL_ACCOUNT_ID_KEY),
  };
}

async function launchSolid(args: SolidLaunchArgs) {
  const session = args.ui.session;
  if (session === undefined) {
    throw new Error(
      'launchActor: solid-dom host requires a MultiAppSolidDomSession (in-process tests)'
    );
  }
  const runFor = args.ui.runFor;
  const history = await actorHistory(args.harness, args.id, args.initialPath);
  const device = inProcessDevice(await args.harness.client(args.id));
  const { viewport, changeViewport } = reactiveViewport(runFor);
  const setViewport = async (next: { width: number; height: number }) => {
    session.setActorViewport(args.id, next);
    await changeViewport(next);
  };
  const stopReturns = args.harness
    .browser(args.id)
    .onReturnToApp((path) => history.set({ value: path, replace: true }));
  const raw = await createSolidDomClientDriver({
    harness: args.harness,
    id: args.id,
    session,
    runFor,
    history,
    viewport,
    shortcutsActive: () => args.ui.focusedActor() === args.id,
  });
  await raw.launch();
  const currentPath = () => Promise.resolve(history.get());
  return {
    raw,
    closeResources: () => {
      stopReturns();
      return Promise.resolve();
    },
    openLink: (path: string) => navigateActor(history, runFor, path),
    currentPath,
    setViewport,
    device,
    ...inProcessActorPorts(args.harness, args.id, {
      currentPath,
      ...(args.relaunchAfterRestore === undefined
        ? {}
        : { relaunchAfterRestore: args.relaunchAfterRestore }),
    }),
  };
}

type LaunchedEntry =
  | Awaited<ReturnType<typeof launchWebview>>
  | Awaited<ReturnType<typeof launchSolid>>;

function actorEntryOf(id: string, entry: LaunchedEntry): ActorEntry {
  const { raw, closeResources, ...device } = entry;
  return {
    raw,
    closeResources,
    handle: {
      id,
      ui: raw,
      ...device,
    },
  };
}

export async function launchWebviewActor(
  args: WebviewLaunchArgs
): Promise<ActorEntry> {
  return actorEntryOf(args.id, await launchWebview(args));
}

export async function launchActor(args: LaunchActorArgs): Promise<ActorEntry> {
  if (args.ui.kind === 'bun-webview')
    return launchWebviewActor({ ...args, ui: args.ui });
  return actorEntryOf(args.id, await launchSolid({ ...args, ui: args.ui }));
}

async function navigateActor(
  history: MemoryHistoryAdapter,
  runFor: (durationMs: number) => Promise<void>,
  path: string
): Promise<void> {
  history.set({ value: path });
  await runFor(0);
}

const closeLogger = createLogger({
  name: 'harness-actor-close',
  now: () => wallClock.now(),
});

async function closeStep(what: string, step: () => Promise<void>) {
  try {
    await step();
  } catch (error) {
    closeLogger.error('actor close step failed', {
      what,
      error: String(error),
    });
  }
}

export async function closeActorEntry(entry: ActorEntry): Promise<void> {
  await closeStep('driver', () => entry.raw.close());
  await closeStep('resources', () => entry.closeResources());
}
