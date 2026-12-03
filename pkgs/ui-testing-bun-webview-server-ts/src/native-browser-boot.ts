// @io-wall-ok platform
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { BunWebviewDriver } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-driver';
import { browserCallDiagnostics } from './browser-call-diagnostics';
import { serveBrowserProcess } from './browser-process-server';
import { chromeDocumentLoad } from './chrome-document-load';
import { chromeDocumentVisibility } from './chrome-document-visibility';
import { crashAwareView } from './chrome-renderer-crash';
import { chromeExposedControl } from './document-region';
import type { BrowserDeviceOptions } from './wall-io';

serveBrowserProcess(async (options: BrowserDeviceOptions) => {
  const backend: Bun.WebView.Backend =
    process.platform === 'darwin' ? 'webkit' : { type: 'chrome', url: false };
  const view = new Bun.WebView({
    width: 390,
    height: 844,
    backend,
    dataStore: options.dataStore,
  });
  const diagnostics = browserCallDiagnostics(wallClock, wallTimers);
  const documentLoad = chromeDocumentLoad(view);
  const opener = crashAwareView(view);
  const driver = new BunWebviewDriver({
    view: diagnostics.view(opener, 'opener'),
    ...(backend !== 'webkit' && {
      readDocumentVisibility: chromeDocumentVisibility(opener, diagnostics),
    }),
    baseUrl: options.initialUrl,
    drawnBoxes: true,
    ...(options.actorId === undefined ? {} : { actorId: options.actorId }),
    popupOptions: {
      backend,
      dataStore: options.dataStore,
      createView: (init) => diagnostics.view(new Bun.WebView(init), 'popup'),
    },
    timers: wallTimers,
  });
  return {
    view,
    driver,
    ...(backend !== 'webkit' && {
      documentLoad,
      readExposedControl: chromeExposedControl((method, params) =>
        diagnostics.watch(`opener.cdp(${method})`, () =>
          opener.cdp(method, params)
        )
      ),
      activateBeforeNavigate: async () => {
        await opener.cdp('Page.bringToFront', {});
      },
    }),
    traceCall: diagnostics.traceCall,
    close: () => driver.close(),
  };
});
