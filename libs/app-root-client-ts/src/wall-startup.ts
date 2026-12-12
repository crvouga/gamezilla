// @io-wall-ok timers

import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { HttpClient, HttpFetch } from '@pkgs/http-client-shared-ts/types';
import { warmWebSqlClient } from '@pkgs/sql-client-sqlite-web-client-ts/web-sql-client';
import {
  pendingInteractionRequestTraceparent,
  runInInteractionRequestContext,
} from '@pkgs/sync-engine-shared-ts/interaction-correlation';
import { afterNextPaint } from './after-next-paint';
import {
  evaluateOpeningStages,
  openingStageUrls,
} from './evaluate-opening-stages';
import type { OfflineNetworkController } from './offline-network-controller';
import { createOfflineHttp } from './offline-network-http';
import { refreshStartupModulesFromOrigin } from './refresh-startup-modules';
import { wallStartupProgress } from './startup-progress';
import { type StartupStallWatch, watchStartupStall } from './startup-stall';

export { wallCreateId } from './wall-create-id';

type BrowserTimerHandle = ReturnType<typeof setTimeout>;

function isBrowserTimerHandle(handle: unknown): handle is BrowserTimerHandle {
  return (
    typeof handle === 'number' ||
    (typeof handle === 'object' && handle !== null)
  );
}

const startupTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => {
    if (isBrowserTimerHandle(handle)) clearTimeout(handle);
  },
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (handle) => {
    if (isBrowserTimerHandle(handle)) clearInterval(handle);
  },
};

export function watchStartupStallOnWall(
  watch: Omit<StartupStallWatch, 'timers' | 'progress'>
): void {
  watchStartupStall({
    ...watch,
    timers: startupTimers,
    progress: wallStartupProgress,
  });
}

function fetchModuleAhead(document: Document, url: string): void {
  const link = document.createElement('link');
  link.rel = 'modulepreload';
  link.crossOrigin = '';
  link.href = url;
  document.head.append(link);
}

export function evaluateOpeningStagesOnWall(
  document: Document
): Promise<void> {
  return evaluateOpeningStages(openingStageUrls(document), {
    fetchAhead: (url) => fetchModuleAhead(document, url),
    evaluate: (url) => import(/* @vite-ignore */ url),
    nextFrame: () =>
      afterNextPaint(startupTimers, {
        request: (callback) => requestAnimationFrame(callback),
        cancel: (handle) => cancelAnimationFrame(handle),
      }),
  });
}

export function refreshStartupModulesOnWall(document: Document): Promise<void> {
  return refreshStartupModulesFromOrigin(document, startupTimers);
}

function wallFetch(
  send: HttpFetch,
  input: RequestInfo | URL,
  init?: RequestInit
) {
  const traceparent = pendingInteractionRequestTraceparent();
  if (traceparent === undefined) return send(input, init);
  const headers = new Headers(
    input instanceof Request ? input.headers : undefined
  );
  for (const [key, value] of new Headers(init?.headers)) {
    headers.set(key, value);
  }
  if (!headers.has('traceparent')) headers.set('traceparent', traceparent);
  const run = () => send(input, { ...init, headers });
  return runInInteractionRequestContext(traceparent, run);
}

export function createWallTracedHttp(http: HttpClient): HttpClient {
  const { fetch: send } = http;
  return {
    fetch: (input, init) => wallFetch(send, input, init),
  };
}

export function createWallOfflineHttp(
  offline: OfflineNetworkController,
  http: HttpClient
): HttpClient {
  const { fetch: send } = http;
  return {
    fetch: createOfflineHttp(offline, (input, init) =>
      wallFetch(send, input, init)
    ),
  };
}

export function warmLocalDatabase(): void {
  warmWebSqlClient();
}
