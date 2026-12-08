import { isInventory } from '@pkgs/ui-testing-bun-webview-shared-ts/inventory-guard';
import type {
  ActiveFocus,
  Driver,
  DriverNode,
  ElementLayout,
} from '@pkgs/ui-testing-root-shared-ts/driver';
import type {
  Inventory,
  InventoryCapable,
} from '@pkgs/ui-testing-root-shared-ts/inventory';
import type { ScreencastFrame } from './chrome-screencast';
import type { VisibleRegion } from './document-region';

export type DocumentControls = Pick<Driver, 'get'> & {
  readonly visibleRegion: VisibleRegion;
  readonly exposedControl: (origin: string, testId: string) => Promise<boolean>;
};

export type BrowserDocument = {
  readonly origin: string;
  readonly title: string;
};

export type BrowserCall = {
  readonly target: 'driver' | 'node' | 'document-node' | 'view' | 'screencast';
  readonly path: readonly string[];
  readonly method: string;
  readonly args: readonly unknown[];
};

export type BrowserRpc = (call: BrowserCall) => Promise<unknown>;

type NodeTarget = 'node' | 'document-node';

type NodeFactory = {
  readonly make: (path: readonly string[], target: NodeTarget) => DriverNode;
};

export function runsNoPageCode(call: BrowserCall): boolean {
  return (
    (call.target === 'view' &&
      (call.method === 'loadedUrl' ||
        call.method === 'readyDocument' ||
        call.method === 'exposedControl')) ||
    (call.target === 'driver' && call.method === 'close')
  );
}

export function isRecord(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function invalidReply(expected: string, value: unknown): Error {
  const kind = value === null ? 'null' : typeof value;
  return new Error(
    `The isolated browser replied with ${kind}, expected ${expected}`
  );
}

function invalidRequest(what: string): Error {
  return new Error(`The browser request has an invalid ${what}`);
}

function callOn(
  rpc: BrowserRpc,
  target: BrowserCall['target'],
  path: readonly string[]
): (method: string, ...args: unknown[]) => Promise<unknown> {
  return (method, ...args) => rpc({ target, path, method, args });
}

export function acknowledged(reply: Promise<unknown>): Promise<void> {
  return reply.then(() => undefined);
}

export function replyString(value: unknown): string {
  if (typeof value === 'string') return value;
  throw invalidReply('a string', value);
}

export function replyStringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return replyString(value);
}

export function replyBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  throw invalidReply('a boolean', value);
}

function numberField(record: object, key: string): number {
  const value: unknown = Reflect.get(record, key);
  if (typeof value === 'number') return value;
  throw invalidReply(`a number for ${key}`, value);
}

function stringField(record: object, key: string): string {
  const value: unknown = Reflect.get(record, key);
  if (typeof value === 'string') return value;
  throw invalidReply(`a string for ${key}`, value);
}

export function replyLayout(value: unknown): ElementLayout | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) throw invalidReply('a layout', value);
  return {
    x: numberField(value, 'x'),
    y: numberField(value, 'y'),
    width: numberField(value, 'width'),
    height: numberField(value, 'height'),
  };
}

export function replyDocument(value: unknown): BrowserDocument | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) throw invalidReply('a document', value);
  return {
    origin: stringField(value, 'origin'),
    title: stringField(value, 'title'),
  };
}

function replyFrame(value: unknown): ScreencastFrame {
  if (!isRecord(value)) throw invalidReply('a screencast frame', value);
  return {
    timestamp: numberField(value, 'timestamp'),
    jpeg: stringField(value, 'jpeg'),
  };
}

export function replyFrames(value: unknown): readonly ScreencastFrame[] {
  if (!Array.isArray(value)) throw invalidReply('screencast frames', value);
  return value.map(replyFrame);
}

export function replyInventory(value: unknown): Inventory {
  if (isInventory(value)) return value;
  throw invalidReply('an inventory', value);
}

export function replyActiveFocus(value: unknown): ActiveFocus | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) throw invalidReply('an active focus', value);
  return {
    testId: replyStringOrNull(Reflect.get(value, 'testId')),
    screen: replyStringOrNull(Reflect.get(value, 'screen')),
    tagName: stringField(value, 'tagName'),
    role: replyStringOrNull(Reflect.get(value, 'role')),
  };
}

function callTarget(value: unknown): BrowserCall['target'] {
  if (
    value === 'driver' ||
    value === 'node' ||
    value === 'document-node' ||
    value === 'view' ||
    value === 'screencast'
  )
    return value;
  throw invalidRequest('call target');
}

function stringOf(value: unknown, what: string): string {
  if (typeof value === 'string') return value;
  throw invalidRequest(what);
}

function stringsOf(value: unknown, what: string): string[] {
  if (!Array.isArray(value)) throw invalidRequest(what);
  const strings = value.filter(
    (item): item is string => typeof item === 'string'
  );
  if (strings.length !== value.length) throw invalidRequest(what);
  return strings;
}

export function parseBrowserCall(value: unknown): BrowserCall {
  if (!isRecord(value)) throw invalidRequest('call');
  const args: unknown = Reflect.get(value, 'args');
  if (!Array.isArray(args)) throw invalidRequest('call args');
  return {
    target: callTarget(Reflect.get(value, 'target')),
    path: stringsOf(Reflect.get(value, 'path'), 'call path'),
    method: stringOf(Reflect.get(value, 'method'), 'call method'),
    args,
  };
}

function buildNode(
  rpc: BrowserRpc,
  path: readonly string[],
  target: NodeTarget,
  nodes: NodeFactory
): DriverNode {
  const call = callOn(rpc, target, path);
  return {
    get: (id) => nodes.make([...path, id], target),
    attribute: (name) => call('attribute', name).then(replyStringOrNull),
    tap: (options) => acknowledged(call('tap', options)),
    tapAt: (position, options) =>
      acknowledged(call('tapAt', position, options)),
    drag: (from, to, options) => acknowledged(call('drag', from, to, options)),
    layout: () => call('layout').then(replyLayout),
    input: (text, options) => acknowledged(call('input', text, options)),
    selectFile: (file) => acknowledged(call('selectFile', file)),
    clear: () => acknowledged(call('clear')),
    key: (key, phase) =>
      acknowledged(phase ? call('key', key, phase) : call('key', key)),
    scroll: (direction, amount) =>
      acknowledged(call('scroll', direction, amount)),
    wait: (state, options) => acknowledged(call('wait', state, options)),
    isVisible: () => call('isVisible').then(replyBoolean),
    text: () => call('text').then(replyStringOrNull),
    expect: {
      visible: (options) => acknowledged(call('expect.visible', options)),
      hidden: (options) => acknowledged(call('expect.hidden', options)),
      text: (text, options) => acknowledged(call('expect.text', text, options)),
    },
  };
}

function nodeFactory(rpc: BrowserRpc): NodeFactory {
  const nodes: NodeFactory = {
    make: (path, target) => buildNode(rpc, path, target, nodes),
  };
  return nodes;
}

export function documentControls(rpc: BrowserRpc): DocumentControls {
  const nodes = nodeFactory(rpc);
  const view = callOn(rpc, 'view', []);
  return {
    get: (id) => nodes.make([id], 'document-node'),
    visibleRegion: (origin, markers) =>
      view('visibleRegion', origin, markers).then(replyStringOrNull),
    exposedControl: (origin, testId) =>
      view('exposedControl', origin, testId).then(replyBoolean),
  };
}

export function remoteBrowserDriver(
  rpc: BrowserRpc
): Driver & InventoryCapable {
  const nodes = nodeFactory(rpc);
  const driver = callOn(rpc, 'driver', []);
  return {
    kind: 'isolated-browser',
    get: (id) => nodes.make([id], 'node'),
    launch: () => acknowledged(driver('launch')),
    close: () => acknowledged(driver('close')),
    key: (key) => acknowledged(driver('key', key)),
    snapshotHtml: (options) =>
      driver('snapshotHtml', options).then(replyStringOrNull),
    inventory: () => driver('inventory').then(replyInventory),
    activate: () => acknowledged(driver('activate')),
    activeFocus: () => driver('activeFocus').then(replyActiveFocus),
  };
}
