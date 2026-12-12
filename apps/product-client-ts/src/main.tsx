// @io-wall-ok clock network

import { bootBrowserObservability } from '@libs/app-root-client-ts/boot-browser-observability';
import { BrowserOpening } from '@libs/app-root-client-ts/browser-opening';
import {
  createClient,
  deferredModule,
} from '@libs/app-root-client-ts/create-client';
import { wallClientEnv } from '@libs/app-root-client-ts/wall-client-env';
import { wallOfflineNetworkController } from '@libs/app-root-client-ts/wall-offline-network';
import { technicalKey } from '@libs/product-identity-shared-ts/technical-names';
import {
  APP_SUB_CLIENTS,
  onAppGamePluginsLoaded,
} from '@libs/runtime-client-ts/app-sub-clients';
import { wallSpaceRoomTransport } from '@libs/spaces-client-ts/wall-room-transport';
import { monotonicClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import '@pkgs/ui-root-client-ts/fonts';
import '@pkgs/ui-root-client-ts/application.css';
import { renderApplication } from '@pkgs/ui-root-client-ts/render-application';
import { loadPlatformPorts } from './load-platform-ports';

const offline = wallOfflineNetworkController();
const platform = await loadPlatformPorts();
const http = {
  fetch: (input: RequestInfo | URL, init?: RequestInit) =>
    globalThis.fetch(input, init),
};
const clientEnv = wallClientEnv({
  http,
  ...(platform && { platform }),
  room: wallSpaceRoomTransport(http.fetch),
  offline,
});
bootBrowserObservability({
  monotonicNow: monotonicClock.now,
  env: clientEnv,
  offline,
  timeOriginMs: performance.timeOrigin,
  startWhen: (start) => start(),
});

const root = document.getElementById('root');
if (root === null) {
  throw new Error('#root element missing from index.html');
}

const appSubs = deferredModule(
  () => import('@libs/runtime-shared-ts/app-subs-boot')
);
onAppGamePluginsLoaded(() => {
  void appSubs.peek()?.loadBootGamePlugins();
});

const client = createClient(clientEnv, {
  subs: APP_SUB_CLIENTS,
  loadApp: () => appSubs.load().then((loaded) => loaded.APP),
  poolGlobalKey: `__${technicalKey('sync_engine_pool', '_')}__`,
  offlineController: offline,
});

window.addEventListener('pagehide', () => {
  void client.close();
});

root.replaceChildren();
const dispose = renderApplication(
  () => (
    <BrowserOpening root={root} timers={wallTimers}>
      <client.App />
    </BrowserOpening>
  ),
  root,
  deferredModule
);
if (import.meta.hot) import.meta.hot.dispose(dispose);
