// @io-wall-ok process

import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';
import type { TraceBrowserCall } from './browser-call-diagnostics';
import { type FrameWatch, throwFrameProblems } from './chrome-frame-watch';
import { type LayoutWatch, throwLayoutProblems } from './chrome-layout-watch';
import type { CdpCommands, Screencast } from './chrome-screencast';
import {
  documentMarker,
  type RegionMarkers,
  visibleDocumentRegion,
} from './document-region';
import {
  type BrowserCall,
  isRecord,
  parseBrowserCall,
  runsNoPageCode,
} from './remote-browser-driver';

export type BrowserDevice = {
  readonly driver: Driver & { get(id: string, scope?: 'document'): DriverNode };
  readonly view: object;
  readonly layout: LayoutWatch;
  readonly frames?: FrameWatch;
  readonly screencast?: Screencast & CdpCommands;
  readonly console?: readonly string[];
  readonly network?: readonly string[];
  readonly traceCall?: TraceBrowserCall;
  readonly activateBeforeNavigate?: () => Promise<void>;
  readonly setOffline?: (offline: boolean) => Promise<boolean>;
  readonly readExposedControl?: (testId: string) => Promise<boolean>;
  readonly documentLoad?: () => {
    readonly loading: boolean;
    readonly navigation: number;
  };
  close(): Promise<void>;
};

type BrowserRequest = {
  readonly id: number;
  readonly open?: unknown;
  readonly call?: BrowserCall | undefined;
};

const NATIVE_VIEW_READS = new Set([
  'loadedUrl',
  'readyDocument',
  'visibleRegion',
  'exposedControl',
  'setOffline',
]);

function invalidRequest(): Error {
  return new Error('Invalid browser request');
}

function parseBrowserRequest(raw: unknown): BrowserRequest {
  if (!isRecord(raw)) throw invalidRequest();
  const id: unknown = Reflect.get(raw, 'id');
  if (typeof id !== 'number') throw invalidRequest();
  const call: unknown = Reflect.get(raw, 'call');
  return {
    id,
    open: Reflect.get(raw, 'open'),
    call: call === undefined ? undefined : parseBrowserCall(call),
  };
}

function requestId(raw: unknown): unknown {
  return isRecord(raw) ? Reflect.get(raw, 'id') : undefined;
}

function viewUrl(view: object): string {
  const url: unknown = Reflect.get(view, 'url');
  return typeof url === 'string' ? url : '';
}

function documentState(device: BrowserDevice) {
  const load = device.documentLoad?.();
  return {
    url: viewUrl(device.view),
    loading: Boolean(load?.loading || Reflect.get(device.view, 'loading')),
    navigation: load?.navigation ?? 0,
  };
}

function readyDocument(device: BrowserDevice) {
  const state = documentState(device);
  if (state.loading) return null;
  const url = URL.parse(state.url);
  const title: unknown = Reflect.get(device.view, 'title');
  return url && typeof title === 'string'
    ? { origin: url.origin, title }
    : null;
}

function stringArgument(args: readonly unknown[], index: number): string {
  const value = args[index];
  if (typeof value === 'string') return value;
  throw new Error(`Browser call argument ${index} must be a string`);
}

function regionMarkersArgument(
  args: readonly unknown[],
  index: number
): RegionMarkers {
  const value = args[index];
  if (!isRecord(value))
    throw new Error('Browser call markers must be an object');
  const entries = Object.entries(value);
  if (!entries.every(([, id]) => typeof id === 'string'))
    throw new Error('Browser call markers must map to strings');
  return Object.fromEntries(entries);
}

function readVisibleRegion(
  device: BrowserDevice,
  args: readonly unknown[]
): Promise<string | null> {
  const origin = stringArgument(args, 0);
  const markers = regionMarkersArgument(args, 1);
  const read = documentMarker((id) => device.driver.get(id, 'document'));
  return visibleDocumentRegion(() => documentState(device), read)(
    origin,
    markers
  );
}

async function readExposedControl(
  device: BrowserDevice,
  args: readonly unknown[]
): Promise<boolean> {
  const origin = stringArgument(args, 0);
  const testId = stringArgument(args, 1);
  const read =
    device.readExposedControl ??
    (async (id: string) => device.driver.get(id, 'document').isVisible());
  const found = await visibleDocumentRegion(
    () => documentState(device),
    async () => ((await read(testId)) ? testId : null)
  )(origin, { [testId]: testId });
  return found === testId;
}

async function readNativeView(
  device: BrowserDevice,
  call: BrowserCall
): Promise<unknown> {
  if (call.method === 'loadedUrl') return Reflect.get(device.view, 'url');
  if (call.method === 'readyDocument') return readyDocument(device);
  if (call.method === 'visibleRegion')
    return readVisibleRegion(device, call.args);
  if (call.method === 'setOffline') {
    const offline = call.args[0];
    if (typeof offline !== 'boolean')
      throw new Error('Browser call setOffline requires a boolean');
    return device.setOffline ? device.setOffline(offline) : false;
  }
  return readExposedControl(device, call.args);
}

function invokeScreencast(
  screencast: (Screencast & CdpCommands) | undefined,
  method: string
) {
  if (!screencast) throw new Error('This device cannot record a screencast');
  if (method === 'start') return screencast.start();
  if (method === 'stop') return screencast.stop();
  throw new Error('Unknown screencast operation');
}

function viewReceiver(device: BrowserDevice, method: string): object {
  return method === 'cdp' && device.screencast
    ? device.screencast
    : device.view;
}

function methodOwner(device: BrowserDevice, call: BrowserCall): object {
  if (call.target === 'driver') return device.driver;
  if (call.target === 'view') return viewReceiver(device, call.method);
  const root: Pick<Driver, 'get'> =
    call.target === 'document-node'
      ? { get: (id) => device.driver.get(id, 'document') }
      : device.driver;
  return call.path.reduce<Pick<Driver, 'get'>>(
    (value, id) => value.get(id),
    root
  );
}

function encodeScreenshot(result: unknown): string {
  if (result instanceof Uint8Array)
    return Buffer.from(result).toString('base64');
  throw new Error('The browser did not return screenshot bytes');
}

async function invokeMethod(
  device: BrowserDevice,
  call: BrowserCall
): Promise<unknown> {
  const names = call.method.split('.');
  const owner = names
    .slice(0, -1)
    .reduce<object>(
      (value, name) => Reflect.get(value, name),
      methodOwner(device, call)
    );
  const method = Reflect.get(owner, present(names.at(-1), 'names.at(-1)'));
  const result: unknown = await Reflect.apply(method, owner, [...call.args]);
  return call.method === 'screenshot' ? encodeScreenshot(result) : result;
}

async function invokeView(
  device: BrowserDevice,
  call: BrowserCall
): Promise<unknown> {
  if (call.method === 'navigate') await device.activateBeforeNavigate?.();
  if (NATIVE_VIEW_READS.has(call.method)) return readNativeView(device, call);
  return invokeMethod(device, call);
}

async function settleWatches(device: BrowserDevice): Promise<void> {
  try {
    await device.layout.settle();
  } finally {
    await device.frames?.settle();
  }
}

async function closeDevice(device: BrowserDevice): Promise<void> {
  try {
    await settleWatches(device);
  } finally {
    await device.close();
  }
  throwLayoutProblems(device.layout);
  throwFrameProblems(device.frames);
}

function throwWatchedProblems(device: BrowserDevice): void {
  throwLayoutProblems(device.layout);
  throwFrameProblems(device.frames);
}

function continuesTheTest(call: BrowserCall): boolean {
  return (
    call.target === 'node' ||
    call.target === 'document-node' ||
    (call.target === 'driver' && call.method === 'key')
  );
}

async function invoke(
  device: BrowserDevice,
  call: BrowserCall
): Promise<unknown> {
  if (call.target === 'screencast')
    return invokeScreencast(device.screencast, call.method);
  if (call.target === 'view') return invokeView(device, call);
  if (call.target === 'driver' && call.method === 'close')
    return closeDevice(device);
  return invokeMethod(device, call);
}

function isTracedCall(call: BrowserCall): boolean {
  if (call.target === 'node' || call.target === 'document-node')
    return call.method === 'tap' || call.method === 'isVisible';
  return (
    call.target === 'view' &&
    (call.method === 'visibleRegion' || call.method === 'exposedControl')
  );
}

type HandlerContext = {
  readonly open: (options: unknown) => Promise<BrowserDevice>;
  readonly send: (message: unknown) => void;
  device: BrowserDevice | null;
  queue: Promise<unknown>;
};

async function runRequest(
  context: HandlerContext,
  request: BrowserRequest,
  call: BrowserCall
): Promise<unknown> {
  const current = context.device;
  if (current === null) throw invalidRequest();
  if (call.target === 'driver' && call.method === 'close')
    context.device = null;
  if (continuesTheTest(call)) throwWatchedProblems(current);
  context.send({ id: request.id, stage: 'executing' });
  return isTracedCall(call) && current.traceCall
    ? current.traceCall(
        () => invoke(current, call),
        (operation) =>
          context.send({ id: request.id, stage: 'executing', operation })
      )
    : invoke(current, call);
}

function enqueueRequest(
  context: HandlerContext,
  request: BrowserRequest,
  call: BrowserCall
): Promise<unknown> {
  const turn = context.queue.then(() => runRequest(context, request, call));
  context.queue = turn.catch(() => undefined);
  return turn;
}

async function openDevice(
  context: HandlerContext,
  request: BrowserRequest,
  options: unknown
): Promise<boolean> {
  if (context.device !== null) throw new Error('The browser is already open');
  context.send({ id: request.id, stage: 'opening' });
  context.device = await context.open(options);
  return true;
}

function answerRequest(
  context: HandlerContext,
  request: BrowserRequest
): Promise<unknown> {
  if (request.open !== undefined)
    return openDevice(context, request, request.open);
  if (request.call !== undefined && context.device !== null) {
    const call = request.call;
    return runsNoPageCode(call)
      ? runRequest(context, request, call)
      : enqueueRequest(context, request, call);
  }
  throw invalidRequest();
}

async function handleRequest(
  context: HandlerContext,
  raw: unknown
): Promise<void> {
  try {
    const request = parseBrowserRequest(raw);
    const value = await answerRequest(context, request);
    context.send({
      id: request.id,
      value,
      console: context.device?.console,
      network: context.device?.network,
    });
  } catch (cause) {
    context.send({
      id: requestId(raw),
      error: cause instanceof Error ? cause.message : String(cause),
      errorName: cause instanceof Error ? cause.name : 'Error',
    });
  }
}

export function createBrowserRequestHandler(
  open: (options: unknown) => Promise<BrowserDevice>,
  send: (message: unknown) => void
) {
  const context: HandlerContext = {
    open,
    send,
    device: null,
    queue: Promise.resolve(),
  };
  return {
    handle: (raw: unknown): Promise<void> => handleRequest(context, raw),
    device: () => context.device,
  };
}

export function serveBrowserProcess(
  open: (options: unknown) => Promise<BrowserDevice>
): void {
  const handler = createBrowserRequestHandler(open, (message) =>
    process.send?.(message)
  );
  process.on('message', (raw: unknown) => {
    void handler.handle(raw);
  });
  let closing = false;
  function close(): void {
    if (closing) return;
    closing = true;
    const device = handler.device();
    if (device === null) process.exit(0);
    void device.close().finally(() => process.exit(0));
  }
  process.on('disconnect', close);
  process.on('SIGTERM', close);
}
