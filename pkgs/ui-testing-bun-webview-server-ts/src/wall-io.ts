import { wallTimers } from '@pkgs/clock-shared-ts/wall';
import { createIsolatedProcess } from '@pkgs/os-server-ts/wall-isolated-process';
import type { IsolatedWorker } from '@pkgs/os-server-ts/wall-isolated-worker';
import { browserProcessChannel } from './browser-process-channel';
import type { ScreencastFrame } from './chrome-screencast';
import {
  acknowledged,
  type BrowserCall,
  type BrowserDocument,
  documentControls,
  remoteBrowserDriver,
  replyBoolean,
  replyDocument,
  replyFrames,
  replyString,
} from './remote-browser-driver';

export type BrowserDeviceOptions = {
  readonly initialUrl: string;
  readonly actorId?: string;
  readonly dataStore: { readonly directory: string };
};

type Rpc = <T = unknown>(call: BrowserCall, timeoutMs?: number) => Promise<T>;

function remoteScreencast(rpc: Rpc) {
  const call = (method: 'start' | 'stop') =>
    rpc({ target: 'screencast', path: [], method, args: [] });
  return {
    start: () => acknowledged(call('start')),
    stop: (): Promise<readonly ScreencastFrame[]> =>
      call('stop').then(replyFrames),
  };
}

function remoteView(rpc: Rpc) {
  const view = (method: string, ...args: unknown[]) =>
    rpc({ target: 'view', path: [], method, args });
  return {
    documentControls: (remainingMs: () => number) =>
      documentControls((call) => rpc(call, remainingMs())),
    readyDocument: (timeoutMs: number): Promise<BrowserDocument | null> =>
      rpc<unknown>(
        { target: 'view', path: [], method: 'readyDocument', args: [] },
        timeoutMs
      ).then(replyDocument),
    loadedUrl: () => view('loadedUrl').then(replyString),
    navigate: (url: string) => acknowledged(view('navigate', url)),
    evaluate: <T = unknown>(script: string) =>
      rpc<T>({ target: 'view', path: [], method: 'evaluate', args: [script] }),
    cdp: <T = unknown>(method: string, params?: Record<string, unknown>) =>
      rpc<T>({
        target: 'view',
        path: [],
        method: 'cdp',
        args: [method, params],
      }),
    resize: (width: number, height: number) =>
      acknowledged(view('resize', width, height)),
    setOffline: (offline: boolean) =>
      view('setOffline', offline).then(replyBoolean),
    screenshot: async (options: { encoding: 'buffer' }) =>
      Buffer.from(
        await view('screenshot', options).then(replyString),
        'base64'
      ),
  };
}

function closeOnce(
  close: () => Promise<void>,
  dispose: () => Promise<void>
): () => Promise<void> {
  let closed = false;
  return async () => {
    if (closed) return;
    closed = true;
    try {
      await close();
    } finally {
      await dispose();
    }
  };
}

async function openBrowserTab<Open>(
  channel: ReturnType<typeof browserProcessChannel<Open>>,
  open: Open,
  dispose: () => Promise<void>
) {
  const rpc: Rpc = <T = unknown>(call: BrowserCall, timeoutMs?: number) =>
    channel.request<T>({ call }, timeoutMs);
  const driver = remoteBrowserDriver(rpc);
  const close = closeOnce(driver.close, dispose);
  try {
    await channel.request({ open });
  } catch (error) {
    await dispose();
    throw error;
  }
  return {
    driver: { ...driver, close },
    screencast: remoteScreencast(rpc),
    console: channel.consoleLines,
    network: channel.networkLines,
    view: remoteView(rpc),
    close,
  };
}

export function connectIsolatedBrowser<Open>(
  open: Open,
  process: IsolatedWorker
) {
  const channel = browserProcessChannel<Open>(process, wallTimers);
  return openBrowserTab(channel, open, channel.close);
}

export function createIsolatedBrowserProcess(
  spawn: () => IsolatedWorker = () =>
    createIsolatedProcess(new URL('./native-browser-boot.ts', import.meta.url))
) {
  const channel = browserProcessChannel<BrowserDeviceOptions>(
    spawn(),
    wallTimers
  );
  return {
    open: (options: BrowserDeviceOptions) =>
      openBrowserTab(channel, options, async () => {}),
    close: channel.close,
  };
}
