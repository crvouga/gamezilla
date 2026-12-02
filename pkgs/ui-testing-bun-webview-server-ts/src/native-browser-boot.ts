// @io-wall-ok platform
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { BunWebviewDriver } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-driver';
import { browserCallDiagnostics } from './browser-call-diagnostics';
import { serveBrowserProcess } from './browser-process-server';
import { chromeDocumentLoad } from './chrome-document-load';
import { chromeDocumentVisibility } from './chrome-document-visibility';
import { crashAwareView } from './chrome-renderer-crash';
import { chromeExposedControl } from './document-region';
import { isRecord } from './remote-browser-driver';
import type { BrowserDeviceOptions } from './wall-io';

function requiredText(record: object, key: string): string {
  const value: unknown = Reflect.get(record, key);
  if (typeof value === 'string') return value;
  throw new Error(`Browser device option ${key} must be a string`);
}

function optionalText(record: object, key: string): string | undefined {
  return Reflect.get(record, key) === undefined
    ? undefined
    : requiredText(record, key);
}

function parseBrowserDeviceOptions(raw: unknown): BrowserDeviceOptions {
  if (!isRecord(raw))
    throw new Error('Browser device options must be an object');
  const dataStore: unknown = Reflect.get(raw, 'dataStore');
  if (!isRecord(dataStore))
    throw new Error('Browser device option dataStore must be an object');
  const actorId = optionalText(raw, 'actorId');
  return {
    initialUrl: requiredText(raw, 'initialUrl'),
    ...(actorId === undefined ? {} : { actorId }),
    dataStore: { directory: requiredText(dataStore, 'directory') },
  };
}

serveBrowserProcess(async (raw: unknown) => {
  const options = parseBrowserDeviceOptions(raw);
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
