// @io-wall-ok platform environment
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { BunWebviewDriver } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-driver';
import { browserCallDiagnostics } from './browser-call-diagnostics';
import { serveBrowserProcess } from './browser-process-server';
import { chromeDocumentLoad } from './chrome-document-load';
import { chromeDocumentVisibility } from './chrome-document-visibility';
import { watchChromeFrames } from './chrome-frame-watch';
import { unmeasuredLayout, watchChromeLayout } from './chrome-layout-watch';
import { crashAwareView } from './chrome-renderer-crash';
import { chromeScreencast, createCdpQueue } from './chrome-screencast';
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

function serializeOpenerCdp(opener: ReturnType<typeof crashAwareView>) {
  const enqueueCdp = createCdpQueue();
  return {
    get url() {
      return opener.url;
    },
    get title() {
      return opener.title;
    },
    get loading() {
      return opener.loading;
    },
    navigate: opener.navigate,
    evaluate: opener.evaluate,
    click: opener.click,
    press: opener.press,
    screenshot: opener.screenshot,
    close: opener.close,
    cdp: <T = unknown>(method: string, params?: Record<string, unknown>) =>
      enqueueCdp(() => opener.cdp<T>(method, params)),
  };
}

function offlineNetworkRules(appOrigin: string, offline: boolean) {
  if (!offline) return [];
  return [
    {
      urlPattern: `${appOrigin}/*`,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
      offline: false,
    },
    {
      urlPattern: '',
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
      offline: true,
    },
  ];
}

function createChromeControls(
  view: Bun.WebView,
  serializedOpener: ReturnType<typeof serializeOpenerCdp>,
  diagnostics: ReturnType<typeof browserCallDiagnostics>,
  appOrigin: string
) {
  const runCdp = <T = unknown>(
    method: string,
    params?: Record<string, unknown>
  ) =>
    diagnostics.watch(`opener.cdp(${method})`, () =>
      serializedOpener.cdp<T>(method, params)
    );
  let networkEnabled = false;
  const setOffline = async (offline: boolean): Promise<boolean> => {
    if (!networkEnabled) {
      await runCdp('Network.enable', {});
      networkEnabled = true;
    }
    await runCdp('Network.overrideNetworkState', {
      offline,
      latency: 0,
      downloadThroughput: offline ? 0 : -1,
      uploadThroughput: offline ? 0 : -1,
    });
    await runCdp('Network.emulateNetworkConditionsByRule', {
      offline: false,
      matchedNetworkConditions: offlineNetworkRules(appOrigin, offline),
    });
    return true;
  };
  const activateView = async () => {
    await runCdp('Page.bringToFront', {});
  };
  return {
    screencast: chromeScreencast({
      addEventListener: view.addEventListener.bind(view),
      removeEventListener: view.removeEventListener.bind(view),
      dispatchEvent: view.dispatchEvent.bind(view),
      cdp: serializedOpener.cdp,
    }),
    setOffline,
    activateView,
    readExposedControl: chromeExposedControl((method, params) =>
      runCdp(method, params)
    ),
  };
}

function openLayout(
  view: Bun.WebView,
  opener: ReturnType<typeof serializeOpenerCdp>,
  chrome: boolean,
  initialUrl: string
) {
  if (!chrome)
    return unmeasuredLayout('WebKit does not report layout-shift entries', {
      mustMeasure: Boolean(process.env['CI']),
      report: (message) => console.error(message),
    });
  return watchChromeLayout(
    {
      get url() {
        return view.url;
      },
      addEventListener: view.addEventListener.bind(view),
      evaluate: opener.evaluate,
      cdp: opener.cdp,
    },
    new URL(initialUrl).origin,
    wallTimers
  );
}

function openFrames(
  view: Bun.WebView,
  opener: ReturnType<typeof serializeOpenerCdp>,
  initialUrl: string
) {
  return watchChromeFrames(
    {
      get url() {
        return view.url;
      },
      addEventListener: view.addEventListener.bind(view),
      evaluate: opener.evaluate,
      cdp: opener.cdp,
    },
    new URL(initialUrl).origin,
    (message) => console.error(message)
  );
}

type DriverParts = {
  readonly options: ReturnType<typeof parseBrowserDeviceOptions>;
  readonly backend: Bun.WebView.Backend;
  readonly diagnostics: ReturnType<typeof browserCallDiagnostics>;
  readonly opener: ReturnType<typeof serializeOpenerCdp>;
  readonly chrome: ReturnType<typeof createChromeControls> | undefined;
};

function openDriver(parts: DriverParts): BunWebviewDriver {
  const { options, backend, diagnostics, opener, chrome } = parts;
  return new BunWebviewDriver({
    view: diagnostics.view(opener, 'opener'),
    ...(chrome !== undefined && {
      readDocumentVisibility: chromeDocumentVisibility(opener, diagnostics),
      activateView: chrome.activateView,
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
  const serializedOpener = serializeOpenerCdp(crashAwareView(view));
  const chrome =
    backend !== 'webkit'
      ? createChromeControls(
          view,
          serializedOpener,
          diagnostics,
          new URL(options.initialUrl).origin
        )
      : undefined;
  if (chrome !== undefined) await view.navigate('about:blank');
  const layout = await openLayout(
    view,
    serializedOpener,
    chrome !== undefined,
    options.initialUrl
  );
  const frames =
    chrome === undefined
      ? undefined
      : await openFrames(view, serializedOpener, options.initialUrl);
  const driver = openDriver({
    options,
    backend,
    diagnostics,
    opener: serializedOpener,
    chrome,
  });
  return {
    view,
    driver,
    layout,
    ...(frames !== undefined && { frames }),
    ...(chrome !== undefined && {
      screencast: chrome.screencast,
      documentLoad,
      setOffline: chrome.setOffline,
      readExposedControl: chrome.readExposedControl,
      activateBeforeNavigate: chrome.activateView,
    }),
    traceCall: diagnostics.traceCall,
    close: () => driver.close(),
  };
});
