// @io-wall-ok build storage

import './polyfill-entry';
import {
  iosLobbyButton,
  iosLobbyTapPending,
  paintIosLobbyFirst,
  rememberIosLobbyCounts,
} from '@libs/app-root-client-ts/ios-lobby-paint';
import { pageTimers } from '@libs/app-root-client-ts/page-timers';
import {
  type BrowserApplicationStarter,
  showBrowserStartupFailure,
  startBrowserApplication,
  startupFailureReference,
} from '@libs/app-root-client-ts/start-browser-application';
import { wallStartupProgress } from '@libs/app-root-client-ts/startup-progress';
import { watchStartupStall } from '@libs/app-root-client-ts/startup-stall';
import { technicalKey } from '@libs/product-identity-shared-ts/technical-names';
import {
  iosSecureStorageReady,
  usesIosSnapshotSql,
} from '@pkgs/device-capacitor-client-ts/wall-capacitor-snapshot';
import { nativeStorage } from '@pkgs/device-capacitor-client-ts/wall-capacitor-storage';

const STARTUP_RECOVERY_KEY = technicalKey('dev-startup-recovery', ':');
const STARTUP_STALL_RELOAD_KEY = technicalKey('startup-stall-reload', ':');
const IOS_LOBBY_FALLBACK_MS = 45_000;
const lobbyStart: { started: boolean } = { started: false };

function reloadWithCurrentModules(): void {
  void import('@libs/app-root-client-ts/wall-client-env').then((mod) =>
    mod.refreshStartupModulesOnWall(document).then(() => location.reload())
  );
}

function applicationStarter(
  load: () => Promise<unknown>
): BrowserApplicationStarter {
  return {
    load,
    refreshAssets: () =>
      import('@libs/app-root-client-ts/wall-client-env').then((mod) =>
        mod.refreshStartupModulesOnWall(document)
      ),
    recoveryAttempted: () =>
      sessionStorage.getItem(STARTUP_RECOVERY_KEY) === 'attempted',
    markRecoveryAttempted: () =>
      sessionStorage.setItem(STARTUP_RECOVERY_KEY, 'attempted'),
    clearRecoveryAttempted: () =>
      sessionStorage.removeItem(STARTUP_RECOVERY_KEY),
    reload: () => location.reload(),
    showFailure: (error) =>
      showBrowserStartupFailure({
        document,
        reload: reloadWithCurrentModules,
        development: import.meta.env.DEV,
        reference: startupFailureReference(
          import.meta.env.VITE_COMMIT_HASH ?? '',
          () => 'failed'
        ),
        ...(import.meta.env.DEV ? { error } : {}),
      }),
  };
}

function startMain(): Promise<void> {
  return startBrowserApplication(applicationStarter(() => import('./main')));
}

function loadIosLobby(): Promise<void> {
  const store = nativeStorage();
  return Promise.all([
    import('@libs/app-root-client-ts/ios-snapshot-lobby'),
    import('@libs/spaces-client-ts/ios-hosted-count'),
  ]).then(([lobby, hosted]) => {
    const creating = import('@libs/spaces-client-ts/ios-create-local-space');
    void creating.catch((error: unknown) => {
      console.warn(error);
    });
    return lobby.openIosSnapshotLobby({
      document,
      hydrate: (key) => store.hydrate(key),
      write: (key, value) => store.write(key, value),
      storageReady: iosSecureStorageReady,
      rememberCounts: rememberIosLobbyCounts,
      loadFullApp: () =>
        import('./boot-main').then((boot) => {
          boot.bootMain(startMain);
        }),
      hostedSql: hosted.hostedSpacesCountSql,
      createSpace: (client, identity) =>
        creating.then((mod) => mod.createLocalSpace(client, identity)),
    });
  });
}

function startIosLobby(): void {
  if (lobbyStart.started) return;
  lobbyStart.started = true;
  void startBrowserApplication(applicationStarter(loadIosLobby));
}

function watchIosLobbyTap(): void {
  const root = document.getElementById('root');
  const button = root === null ? null : iosLobbyButton(root);
  if (button === null || button.dataset['iosLobbyStart'] === 'armed') return;
  button.dataset['iosLobbyStart'] = 'armed';
  button.addEventListener('click', startIosLobby);
}

function openIosShell(): void {
  watchIosLobbyTap();
  void Promise.resolve(paintIosLobbyFirst(document)).then(() => {
    watchIosLobbyTap();
    if (iosLobbyTapPending()) startIosLobby();
    pageTimers().setTimeout(startIosLobby, IOS_LOBBY_FALLBACK_MS);
  });
}

function begin(): void {
  if (usesIosSnapshotSql()) {
    openIosShell();
    return;
  }
  void import('./boot-main').then((boot) => {
    boot.bootMain(startMain);
  });
}

watchStartupStall({
  document,
  timers: pageTimers(),
  progress: wallStartupProgress,
  reload: reloadWithCurrentModules,
  autoReloadAttempted: () =>
    sessionStorage.getItem(STARTUP_STALL_RELOAD_KEY) === 'attempted',
  markAutoReloadAttempted: () =>
    sessionStorage.setItem(STARTUP_STALL_RELOAD_KEY, 'attempted'),
  clearAutoReloadAttempted: () =>
    sessionStorage.removeItem(STARTUP_STALL_RELOAD_KEY),
});

begin();
