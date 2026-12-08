// @io-wall-ok network

import type { Timers } from '@pkgs/clock-shared-ts/types';

export const MODULE_REFRESH_TIMEOUT_MS = 5_000;

export type StartupModuleRefresh = {
  readonly document: Document;
  readonly timers: Timers;
  readonly fetch: (
    url: string,
    init: { readonly cache: 'reload'; readonly signal: AbortSignal }
  ) => Promise<unknown>;
};

const STARTUP_MODULE_SELECTOR =
  'link[rel="modulepreload"][href], link[rel="stylesheet"][href], script[type="module"][src]';

export function startupModuleUrls(document: Document): readonly string[] {
  const origin = new URL(document.baseURI).origin;
  const urls = new Set<string>();
  for (const node of document.querySelectorAll(STARTUP_MODULE_SELECTOR)) {
    const reference = node.getAttribute('href') ?? node.getAttribute('src');
    if (reference === null) continue;
    const url = new URL(reference, document.baseURI);
    if (url.origin === origin) urls.add(url.href);
  }
  return [...urls];
}

export async function refreshStartupModules(
  refresh: StartupModuleRefresh
): Promise<void> {
  const abort = new AbortController();
  const deadline = refresh.timers.setTimeout(
    () => abort.abort(),
    MODULE_REFRESH_TIMEOUT_MS
  );
  await Promise.allSettled(
    startupModuleUrls(refresh.document).map((url) =>
      refresh.fetch(url, { cache: 'reload', signal: abort.signal })
    )
  );
  refresh.timers.clearTimeout(deadline);
}

export function refreshStartupModulesFromOrigin(
  document: Document,
  timers: Timers
): Promise<void> {
  return refreshStartupModules({
    document,
    timers,
    fetch: (url, init) => globalThis.fetch(url, init),
  });
}
