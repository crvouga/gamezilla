// @io-wall-ok build storage

import './polyfill-entry';
import { installDeferredModuleRecovery } from '@libs/app-root-client-ts/crash-recovery';
import {
  showBrowserStartupFailure,
  startBrowserApplication,
  startupFailureReference,
} from '@libs/app-root-client-ts/start-browser-application';
import { wallOfflineNetworkController } from '@libs/app-root-client-ts/wall-offline-network';
import {
  createWallOfflineHttp,
  refreshStartupModulesOnWall,
  wallCreateId,
  warmLocalDatabase,
  watchStartupStallOnWall,
} from '@libs/app-root-client-ts/wall-startup';
import { technicalKey } from '@libs/product-identity-shared-ts/technical-names';
import { bugReportEndpoint } from '@pkgs/feedback-client-ts/sender';
import { bootBrowserBugReports } from '@pkgs/feedback-client-ts/wall';
import { globalHttpFetch } from '@pkgs/http-client-shared-ts/global';

if (location.protocol !== 'capacitor:') {
  warmLocalDatabase();
}

const STARTUP_RECOVERY_KEY = technicalKey('dev-startup-recovery', ':');
const STARTUP_STALL_RELOAD_KEY = technicalKey('startup-stall-reload', ':');
const offline = wallOfflineNetworkController();
const startupHttp = createWallOfflineHttp(offline, { fetch: globalHttpFetch });

function reloadWithCurrentModules(): void {
  void refreshStartupModulesOnWall(document).then(() => location.reload());
}

function startApplication(): Promise<void> {
  return startBrowserApplication({
    load: () => import('./main'),
    refreshAssets: () => refreshStartupModulesOnWall(document),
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
          wallCreateId
        ),
        ...(import.meta.env.DEV ? { error } : {}),
      }),
  });
}

watchStartupStallOnWall({
  document,
  reload: reloadWithCurrentModules,
  autoReloadAttempted: () =>
    sessionStorage.getItem(STARTUP_STALL_RELOAD_KEY) === 'attempted',
  markAutoReloadAttempted: () =>
    sessionStorage.setItem(STARTUP_STALL_RELOAD_KEY, 'attempted'),
  clearAutoReloadAttempted: () =>
    sessionStorage.removeItem(STARTUP_STALL_RELOAD_KEY),
});

installDeferredModuleRecovery({
  document,
  storage: () => sessionStorage,
  reload: () => location.reload(),
  build: import.meta.env.VITE_COMMIT_HASH ?? 'unknown',
});

bootBrowserBugReports({
  build: import.meta.env.VITE_COMMIT_HASH ?? 'unknown',
  endpoint: import.meta.env.DEV
    ? '/api/bug-reports'
    : bugReportEndpoint(import.meta.env.VITE_API_URL || location.origin),
  applicationErrorEvent: 'product-crash',
  http: startupHttp,
  startApplication,
});
