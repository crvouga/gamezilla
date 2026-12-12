import { wallTimers } from '@pkgs/clock-shared-ts/wall';
import { watchChromeFrames } from '@pkgs/ui-testing-bun-webview-server-ts/chrome-frame-watch';
import { watchChromeLayout } from '@pkgs/ui-testing-bun-webview-server-ts/chrome-layout-watch';
import {
  chromeScreencast,
  createCdpQueue,
} from '@pkgs/ui-testing-bun-webview-server-ts/chrome-screencast';
import { BunWebviewDriver } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-driver';
import type { BunWebView } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-host';
import {
  browserNetworkEvidence,
  type CdpSession,
  type NetworkEvents,
} from './browser-network-evidence';
import type { LiveTarget } from './live-browser';
import { LIVE_CRASH_EVIDENCE_SCRIPT } from './live-crash-evidence';

const CHROME_BACKEND = { type: 'chrome', url: false } as const;

function formatConsoleArg(arg: unknown): string {
  if (typeof arg === 'string') return arg;
  try {
    return JSON.stringify(arg);
  } catch {
    return String(arg);
  }
}

export type LiveBrowserView = BunWebView &
  NetworkEvents &
  CdpSession &
  EventTarget & { readonly url: string };

async function prepareLiveBrowserCdp(
  runCdp: CdpSession['cdp'],
  viewport: { readonly width: number; readonly height: number },
  capture: 'phone' | 'desktop' | undefined
): Promise<void> {
  if (capture) {
    await runCdp('Emulation.setDeviceMetricsOverride', {
      ...viewport,
      deviceScaleFactor: 1,
      mobile: false,
    });
  }
  await runCdp('Page.addScriptToEvaluateOnNewDocument', {
    source: LIVE_CRASH_EVIDENCE_SCRIPT,
  });
  await runCdp('Network.enable');
}

function createOfflineToggle(
  runCdp: CdpSession['cdp']
): (offline: boolean) => Promise<boolean> {
  return async (offline) => {
    await runCdp('Network.emulateNetworkConditions', {
      offline,
      latency: 0,
      downloadThroughput: offline ? 0 : -1,
      uploadThroughput: offline ? 0 : -1,
    });
    return true;
  };
}

function watchViewLayout(
  view: LiveBrowserView,
  runCdp: CdpSession['cdp'],
  webOrigin: string
) {
  return watchChromeLayout(
    {
      get url() {
        return view.url;
      },
      addEventListener: view.addEventListener.bind(view),
      evaluate: (script) => view.evaluate(script),
      cdp: runCdp,
    },
    new URL(webOrigin).origin,
    wallTimers
  );
}

function watchViewFrames(
  view: LiveBrowserView,
  runCdp: CdpSession['cdp'],
  webOrigin: string,
  consoleLines: string[]
) {
  return watchChromeFrames(
    {
      get url() {
        return view.url;
      },
      addEventListener: view.addEventListener.bind(view),
      evaluate: (script) => view.evaluate(script),
      cdp: runCdp,
    },
    new URL(webOrigin).origin,
    (message) => {
      consoleLines.push(`[frames] ${message}`);
      console.error(message);
    }
  );
}

function chromeScreencastOf(view: LiveBrowserView, runCdp: CdpSession['cdp']) {
  return chromeScreencast({
    addEventListener: view.addEventListener.bind(view),
    removeEventListener: view.removeEventListener.bind(view),
    dispatchEvent: view.dispatchEvent.bind(view),
    cdp: runCdp,
  });
}

export async function openBrowserTab(
  target: Pick<LiveTarget, 'webOrigin' | 'apiOrigin'>,
  createView: (options: Bun.WebView.ConstructorOptions) => LiveBrowserView = (
    options
  ) => new Bun.WebView(options),
  capture?: 'phone' | 'desktop'
) {
  const viewport =
    capture === 'desktop'
      ? { width: 1280, height: 800 }
      : { width: 390, height: 844 };
  const dataStore = 'ephemeral' as const;
  const consoleLines: string[] = [];
  const view = createView({
    ...viewport,
    backend: CHROME_BACKEND,
    dataStore,
    console: (type, ...args) => {
      consoleLines.push(`[${type}] ${args.map(formatConsoleArg).join(' ')}`);
    },
  });
  const enqueueCdp = createCdpQueue();
  const runCdp: CdpSession['cdp'] = (method, params) =>
    enqueueCdp(() => view.cdp(method, params));
  await view.navigate('about:blank');
  await prepareLiveBrowserCdp(runCdp, viewport, capture);
  const layout = await watchViewLayout(view, runCdp, target.webOrigin);
  const frames = await watchViewFrames(
    view,
    runCdp,
    target.webOrigin,
    consoleLines
  );
  const network = browserNetworkEvidence(view);
  const driver = new BunWebviewDriver({
    view,
    baseUrl: target.webOrigin,
    drawnBoxes: true,
    activateView: async () => {
      await runCdp('Page.bringToFront', {});
    },
    popupOptions: { dataStore, backend: CHROME_BACKEND },
    timers: wallTimers,
  });
  return {
    apiOrigin: target.apiOrigin,
    screencast: chromeScreencastOf(view, runCdp),
    setOffline: createOfflineToggle(runCdp),
    view,
    driver,
    layout,
    frames,
    console: consoleLines,
    network,
    close: () => driver.close(),
  };
}
