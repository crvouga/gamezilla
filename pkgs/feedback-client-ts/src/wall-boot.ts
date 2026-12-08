// @io-wall-ok random storage platform dynamic

import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { createCacheApiObjectStore } from '@pkgs/object-store-opfs-shared-ts/impl-cache-api';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { browserDetails } from './browser-details';
import { mountBugReports } from './mount-bug-reports';
import type { ConnectionPort } from './ports';
import { BUG_REPORT_REQUEST_EVENT } from './request-bug-report';
import { browserPort } from './wall-browser';
import { browserScreenshotPort } from './wall-screenshot';
import { browserVideoCompressionPort } from './wall-video';

const PREPARE_AFTER_MS = 8000;
const browserConnection: ConnectionPort = {
  online: () => navigator.onLine,
  subscribe(listener) {
    addEventListener('online', listener);
    addEventListener('offline', listener);
    return () => {
      removeEventListener('online', listener);
      removeEventListener('offline', listener);
    };
  },
};

export type BrowserBugReportsOptions = {
  readonly endpoint: string;
  readonly build?: string;
  readonly startApplication: () => Promise<unknown>;
  readonly applicationErrorEvent?: string;
  readonly http?: HttpClient;
};

export type EarlyErrorRecord = {
  readonly message: string;
  readonly filename: string;
  readonly lineno: number;
  readonly colno: number;
  readonly error: unknown;
};

export type EarlyBugReportEvents = {
  readonly errors: readonly EarlyErrorRecord[];
  readonly rejections: readonly { readonly reason: unknown }[];
  readonly applicationErrors?: readonly unknown[];
  readonly requests: readonly Event[];
};

function replayEarlyBugReportEvents(
  early: EarlyBugReportEvents,
  applicationErrorEvent?: string
): void {
  for (const record of early.errors) {
    window.dispatchEvent(
      new ErrorEvent('error', {
        message: record.message,
        filename: record.filename,
        lineno: record.lineno,
        colno: record.colno,
        error:
          record.error instanceof Error
            ? record.error
            : new Error(record.message),
      })
    );
  }
  for (const record of early.rejections) {
    window.dispatchEvent(
      new ErrorEvent('error', {
        error:
          record.reason instanceof Error
            ? record.reason
            : new Error(String(record.reason)),
        message: String(record.reason),
      })
    );
  }
  if (applicationErrorEvent !== undefined) {
    for (const detail of early.applicationErrors ?? []) {
      document.dispatchEvent(
        new CustomEvent(applicationErrorEvent, { detail })
      );
    }
  }
  for (const event of early.requests) {
    const detail: unknown =
      event instanceof CustomEvent ? event.detail : undefined;
    document.dispatchEvent(
      new CustomEvent(BUG_REPORT_REQUEST_EVENT, { detail })
    );
  }
}

export function mountBrowserBugReports(
  options: BrowserBugReportsOptions & { readonly http: HttpClient },
  host: HTMLElement,
  early: EarlyBugReportEvents
) {
  const screenshot = browserScreenshotPort(document);
  const bugReports = mountBugReports({
    window,
    document,
    host,
    endpoint: options.endpoint,
    http: options.http,
    store:
      'caches' in globalThis
        ? createCacheApiObjectStore({
            baseDir: 'bug-reports',
            caches: globalThis.caches,
          })
        : new ObjectStoreImplInMemory(),
    clock: wallClock,
    timers: wallTimers,
    createId: () => crypto.randomUUID(),
    screenshot,
    compressVideo: browserVideoCompressionPort(document),
    connection: browserConnection,
    providers: browserDetails(window, options.build ?? 'unknown'),
    browser: browserPort(window),
    loadSurface: () => import('./bug-report-surface-wall'),
    ...(options.applicationErrorEvent
      ? { applicationErrorEvent: options.applicationErrorEvent }
      : {}),
  });
  const prepareTimer = wallTimers.setTimeout(() => {
    screenshot.prepare();
    bugReports.prepareSurface();
  }, PREPARE_AFTER_MS);
  replayEarlyBugReportEvents(early, options.applicationErrorEvent);
  return {
    ...bugReports,
    dispose(): void {
      wallTimers.clearTimeout(prepareTimer);
      bugReports.dispose();
    },
  };
}
