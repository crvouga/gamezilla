// @io-wall-ok — one actor's native browser and durable profile, owned by its parent.
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { BunWebviewDriver } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-driver';
import { browserCallDiagnostics } from './browser-call-diagnostics';
import { serveBrowserProcess } from './browser-process-server';
import { chromeDocumentLoad } from './chrome-document-load';
import { chromeDocumentVisibility } from './chrome-document-visibility';
import { chromeExposedControl } from './document-region';
import { withSlowReadProbe } from './slow-read-probe';
import type { BrowserDeviceOptions } from './wall-io';

serveBrowserProcess(async (options: BrowserDeviceOptions) => {
  // Match the native harness matrix: WebKit on macOS, Chrome elsewhere.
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
  const driver = new BunWebviewDriver({
    view: diagnostics.view(view, 'opener'),
    ...(backend !== 'webkit' && {
      readDocumentVisibility: withSlowReadProbe(
        chromeDocumentVisibility(view, diagnostics),
        () =>
          diagnostics.watch('opener.cdp(Browser.getVersion) liveness', () =>
            view.cdp('Browser.getVersion', {})
          ),
        wallTimers
      ),
    }),
    baseUrl: options.initialUrl,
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
          view.cdp(method, params)
        )
      ),
      // The new document seeds sync from its initial visibility.
      activateBeforeNavigate: async () => {
        await view.cdp('Page.bringToFront', {});
      },
    }),
    traceCall: diagnostics.traceCall,
    close: () => driver.close(),
  };
});
