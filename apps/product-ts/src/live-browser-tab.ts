import { wallTimers } from '@pkgs/clock-shared-ts/wall';
import { chromeScreencast } from '@pkgs/ui-testing-bun-webview-server-ts/chrome-screencast';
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
  EventTarget;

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
  await view.navigate('about:blank');
  if (capture) {
    await view.cdp('Emulation.setDeviceMetricsOverride', {
      ...viewport,
      deviceScaleFactor: 1,
      mobile: false,
    });
  }
  await view.cdp('Page.addScriptToEvaluateOnNewDocument', {
    source: LIVE_CRASH_EVIDENCE_SCRIPT,
  });
  await view.cdp('Network.enable');
  const network = browserNetworkEvidence(view);
  const driver = new BunWebviewDriver({
    view,
    baseUrl: target.webOrigin,
    drawnBoxes: true,
    popupOptions: { dataStore, backend: CHROME_BACKEND },
    timers: wallTimers,
  });
  return {
    apiOrigin: target.apiOrigin,
    screencast: chromeScreencast(view),
    view,
    driver,
    console: consoleLines,
    network,
    close: () => driver.close(),
  };
}
