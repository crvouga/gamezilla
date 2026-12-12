// @io-wall-ok clock network

import { afterNextPaint } from '@libs/app-root-client-ts/after-next-paint';
import { bootBrowserObservability } from '@libs/app-root-client-ts/boot-browser-observability';
import {
  BrowserOpening,
  useBrowserOpening,
} from '@libs/app-root-client-ts/browser-opening';
import {
  createClient,
  deferredModule,
} from '@libs/app-root-client-ts/create-client';
import {
  wallClientEnv,
  wallWebAnimationFramePort,
} from '@libs/app-root-client-ts/wall-client-env';
import { wallOfflineNetworkController } from '@libs/app-root-client-ts/wall-offline-network';
import { technicalKey } from '@libs/product-identity-shared-ts/technical-names';
import {
  APP_SUB_CLIENTS,
  onAppGamePluginsLoaded,
} from '@libs/runtime-client-ts/app-sub-clients';
import { wallSpaceRoomTransport } from '@libs/spaces-client-ts/wall-room-transport';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { monotonicClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import '@pkgs/ui-root-client-ts/application.css';
import '@pkgs/ui-root-client-ts/fonts';
import { renderApplication } from '@pkgs/ui-root-client-ts/render-application';
import type { JSX } from '@solidjs/web';
import { onCleanup } from 'solid-js';
import './polyfill-entry';
import './styles.css';

const appSubs = deferredModule(() =>
  import('@libs/runtime-shared-ts/app-subs-boot').then((loaded) => {
    document.dispatchEvent(new Event('product-ready'));
    return loaded;
  })
);
onAppGamePluginsLoaded(() => {
  void appSubs.peek()?.loadBootGamePlugins();
});

const root = document.getElementById('root');
assert.ok(root !== null, 'root element is missing');

function AppBoot(): JSX.Element {
  const offline = wallOfflineNetworkController();
  const http = {
    fetch: (input: RequestInfo | URL, init?: RequestInit) =>
      globalThis.fetch(input, init),
  };
  const env = wallClientEnv({
    http,
    room: wallSpaceRoomTransport(http.fetch),
    offline,
  });
  const opening = useBrowserOpening();
  bootBrowserObservability({
    monotonicNow: monotonicClock.now,
    env,
    offline,
    timeOriginMs: performance.timeOrigin,
    startWhen: (start) =>
      opening === null
        ? start()
        : opening.afterReveal(() => {
            wallTimers.setTimeout(start, 0);
          }),
  });
  const client = createClient(env, {
    subs: APP_SUB_CLIENTS,
    loadApp: () => appSubs.load().then((loaded) => loaded.APP),
    poolGlobalKey: `__${technicalKey('sync_engine_pool', '_')}__`,
    offlineController: offline,
  });
  const onPageHide = (): void => {
    void client.close();
  };
  window.addEventListener('pagehide', onPageHide);
  onCleanup(() => {
    window.removeEventListener('pagehide', onPageHide);
    void client.close();
  });
  return <client.App />;
}

function renderAppBoot(root: HTMLElement): void {
  root.replaceChildren();
  const dispose = renderApplication(
    () => (
      <BrowserOpening root={root} timers={wallTimers}>
        <AppBoot />
      </BrowserOpening>
    ),
    root
  );
  if (import.meta.hot) import.meta.hot.dispose(dispose);
}

void afterNextPaint(wallTimers, wallWebAnimationFramePort()).then(() => {
  renderAppBoot(root);
});
