// @io-wall-ok build

import {
  createWallOfflineHttp,
  warmLocalDatabase,
} from '@libs/app-root-client-ts/wall-client-env';
import { wallOfflineNetworkController } from '@libs/app-root-client-ts/wall-offline-network';
import { usesIosSnapshotSql } from '@pkgs/device-capacitor-client-ts/wall-capacitor-snapshot';
import { bugReportEndpoint } from '@pkgs/feedback-client-ts/sender';
import { bootBrowserBugReports } from '@pkgs/feedback-client-ts/wall';
import { globalHttpFetch } from '@pkgs/http-client-shared-ts/global';

const boot: { started: boolean } = { started: false };

export function bootMain(startApplication: () => Promise<unknown>): void {
  if (boot.started) return;
  boot.started = true;
  warmLocalDatabase({ snapshot: usesIosSnapshotSql() });
  const offline = wallOfflineNetworkController();
  bootBrowserBugReports({
    build: import.meta.env.VITE_COMMIT_HASH ?? 'unknown',
    endpoint: import.meta.env.DEV
      ? '/api/bug-reports'
      : bugReportEndpoint(import.meta.env.VITE_API_URL || location.origin),
    applicationErrorEvent: 'product-crash',
    http: createWallOfflineHttp(offline, { fetch: globalHttpFetch }),
    startApplication,
  });
}
